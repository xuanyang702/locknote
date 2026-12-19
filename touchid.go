// Touch ID 解锁（仅 macOS 桌面端）。
//
// 原理：开启后，把当前密码库的 dataKey（真正用来解密笔记的密钥，而不是主密码）
// 存进 macOS 登录钥匙串。解锁时先用 LocalAuthentication 弹出 Touch ID 验证，
// 通过后再从钥匙串取出 dataKey，并用校验文件确认它属于当前密码库，然后解锁。
// 主密码本身不会被保存到任何地方。
package main

import (
	"locknote/internal/touchid"
	"sync"
)

var touchIDMu sync.Mutex

// TouchIDStatus 返回给前端的 Touch ID 状态
type TouchIDStatus struct {
	Supported bool `json:"supported"` // 当前平台是否支持（仅 macOS）
	Available bool `json:"available"` // 本机 Touch ID 当前是否可用（有硬件且已录入指纹）
	Lockout   bool `json:"lockout"`   // Touch ID 因尝试次数过多被锁定
	Enabled   bool `json:"enabled"`   // 是否已开启（钥匙串里存有解锁密钥）
}

// TouchIDUnlockResult 是 Touch ID 解锁的结果
type TouchIDUnlockResult struct {
	Success bool   `json:"success"`
	Code    string `json:"code"` // ok / cancelled / unavailable / not_found / failed / keychain_error / lockout / stale
}

func (a *App) GetTouchIDStatus() TouchIDStatus {
	status := TouchIDStatus{Supported: touchid.Supported}
	if !touchid.Supported {
		return status
	}
	switch touchid.Available() {
	case touchid.ResultOK:
		status.Available = true
	case touchid.ResultLockout:
		status.Lockout = true
	}
	if enabled, err := touchid.HasStoredKey(); err == nil {
		status.Enabled = enabled
	}
	return status
}

// EnableTouchID 开启 Touch ID 解锁：要求应用已解锁（用户已通过主密码），并再做一次 Touch ID 验证。
func (a *App) EnableTouchID(reason string) (TouchIDUnlockResult, error) {
	touchIDMu.Lock()
	defer touchIDMu.Unlock()

	if !touchid.Supported {
		return TouchIDUnlockResult{Code: touchid.ResultUnavailable.String()}, nil
	}
	c, err := a.coreOrErr()
	if err != nil {
		return TouchIDUnlockResult{}, err
	}
	key, err := c.CopyDataKey()
	if err != nil {
		return TouchIDUnlockResult{}, err
	}
	defer zeroBytes(key)

	res := touchid.Verify(reason)
	if res != touchid.ResultOK {
		return TouchIDUnlockResult{Code: res.String()}, nil
	}
	if err := touchid.StoreKey(key); err != nil {
		return TouchIDUnlockResult{}, err
	}
	return TouchIDUnlockResult{Success: true, Code: "ok"}, nil
}

// DisableTouchID 关闭 Touch ID 解锁：删除钥匙串里的解锁密钥。
func (a *App) DisableTouchID() error {
	touchIDMu.Lock()
	defer touchIDMu.Unlock()
	if !touchid.Supported {
		return nil
	}
	return touchid.DeleteKey()
}

// UnlockWithTouchID 用 Touch ID 解锁。
func (a *App) UnlockWithTouchID(reason string) (TouchIDUnlockResult, error) {
	touchIDMu.Lock()
	defer touchIDMu.Unlock()

	if !touchid.Supported {
		return TouchIDUnlockResult{Code: touchid.ResultUnavailable.String()}, nil
	}
	c, err := a.coreOrErr()
	if err != nil {
		return TouchIDUnlockResult{}, err
	}
	enabled, err := touchid.HasStoredKey()
	if err != nil {
		return TouchIDUnlockResult{}, err
	}
	if !enabled {
		return TouchIDUnlockResult{Code: touchid.ResultNotFound.String()}, nil
	}

	// 第一步：Touch ID 验证
	if res := touchid.Verify(reason); res != touchid.ResultOK {
		return TouchIDUnlockResult{Code: res.String()}, nil
	}

	// 第二步：从钥匙串取出 dataKey
	key, res, err := touchid.ReadKeyWithBiometric(reason)
	if err != nil {
		return TouchIDUnlockResult{}, err
	}
	if res != touchid.ResultOK {
		return TouchIDUnlockResult{Code: res.String()}, nil
	}
	defer zeroBytes(key)

	ok, err := c.UnlockWithDataKey(key)
	if err != nil {
		return TouchIDUnlockResult{}, err
	}
	if !ok {
		// 钥匙串里的密钥不属于当前密码库（例如数据目录被换成了另一个密码库）：删除它
		_ = touchid.DeleteKey()
		return TouchIDUnlockResult{Code: "stale"}, nil
	}
	return TouchIDUnlockResult{Success: true, Code: "ok"}, nil
}

// clearTouchIDKey 删除钥匙串里的解锁密钥（忽略错误）
func (a *App) clearTouchIDKey() {
	if !touchid.Supported {
		return
	}
	touchIDMu.Lock()
	defer touchIDMu.Unlock()
	_ = touchid.DeleteKey()
}

func zeroBytes(b []byte) {
	for i := range b {
		b[i] = 0
	}
}
