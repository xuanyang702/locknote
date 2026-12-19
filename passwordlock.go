// 关闭密码 / 自动解锁（仅 macOS 桌面端）。
//
// 原理：用户在设置里关闭密码后，把当前密码库的 dataKey 存进 macOS 登录钥匙串
// （与 Touch ID 条目分开的 service）。启动或从锁定返回时静默取出 dataKey 解锁，
// 不再弹出密码框。磁盘上的笔记仍用 dataKey 加密；主密码记录保留，重新开启密码后
// 仍可使用原密码解锁。
package main

import (
	"locknote/internal/touchid"
	"sync"
)

var passwordLockMu sync.Mutex

// PasswordLockStatus 返回给前端的“关闭密码”状态
type PasswordLockStatus struct {
	Supported bool `json:"supported"` // 当前平台是否支持（仅 macOS 钥匙串）
	Disabled  bool `json:"disabled"`  // 是否已关闭密码（钥匙串里存有自动解锁密钥）
}

// PasswordLockResult 是关闭/自动解锁操作的结果
type PasswordLockResult struct {
	Success bool   `json:"success"`
	Code    string `json:"code"` // ok / wrong_password / unavailable / not_found / failed / keychain_error / locked / stale
}

func (a *App) GetPasswordLockStatus() PasswordLockStatus {
	status := PasswordLockStatus{Supported: touchid.Supported}
	if !touchid.Supported {
		return status
	}
	if disabled, err := touchid.HasAutoUnlockKey(); err == nil {
		status.Disabled = disabled
	}
	return status
}

func (a *App) isPasswordLockDisabled() bool {
	if !touchid.Supported {
		return false
	}
	ok, err := touchid.HasAutoUnlockKey()
	return err == nil && ok
}

// DisablePasswordLock 关闭密码：应用须已解锁，并验证当前主密码后，把 dataKey 写入自动解锁钥匙串。
func (a *App) DisablePasswordLock(password string) (PasswordLockResult, error) {
	passwordLockMu.Lock()
	defer passwordLockMu.Unlock()

	if !touchid.Supported {
		return PasswordLockResult{Code: "unavailable"}, nil
	}
	c, err := a.coreOrErr()
	if err != nil {
		return PasswordLockResult{}, err
	}
	if !c.IsUnlocked() {
		return PasswordLockResult{Code: "locked"}, nil
	}
	if err := c.VerifyMasterPassword(password); err != nil {
		return PasswordLockResult{Code: "wrong_password"}, nil
	}
	key, err := c.CopyDataKey()
	if err != nil {
		return PasswordLockResult{}, err
	}
	defer zeroBytes(key)

	if err := touchid.StoreAutoUnlockKey(key); err != nil {
		return PasswordLockResult{}, err
	}
	return PasswordLockResult{Success: true, Code: "ok"}, nil
}

// EnablePasswordLock 重新开启密码：删除自动解锁钥匙串条目，保留主密码记录与 Touch ID。
func (a *App) EnablePasswordLock() (PasswordLockResult, error) {
	passwordLockMu.Lock()
	defer passwordLockMu.Unlock()

	if !touchid.Supported {
		return PasswordLockResult{Code: "unavailable"}, nil
	}
	if err := touchid.DeleteAutoUnlockKey(); err != nil {
		return PasswordLockResult{}, err
	}
	return PasswordLockResult{Success: true, Code: "ok"}, nil
}

// TryAutoUnlock 在“关闭密码”模式下用钥匙串中的 dataKey 静默解锁。
func (a *App) TryAutoUnlock() (PasswordLockResult, error) {
	passwordLockMu.Lock()
	defer passwordLockMu.Unlock()

	if !touchid.Supported {
		return PasswordLockResult{Code: "unavailable"}, nil
	}
	c, err := a.coreOrErr()
	if err != nil {
		return PasswordLockResult{}, err
	}
	if c.IsUnlocked() {
		return PasswordLockResult{Success: true, Code: "ok"}, nil
	}
	enabled, err := touchid.HasAutoUnlockKey()
	if err != nil {
		return PasswordLockResult{}, err
	}
	if !enabled {
		return PasswordLockResult{Code: "not_found"}, nil
	}

	key, res, err := touchid.ReadAutoUnlockKey()
	if err != nil {
		return PasswordLockResult{}, err
	}
	if res != touchid.ResultOK {
		return PasswordLockResult{Code: res.String()}, nil
	}
	defer zeroBytes(key)

	ok, err := c.UnlockWithDataKey(key)
	if err != nil {
		return PasswordLockResult{}, err
	}
	if !ok {
		_ = touchid.DeleteAutoUnlockKey()
		return PasswordLockResult{Code: "stale"}, nil
	}
	return PasswordLockResult{Success: true, Code: "ok"}, nil
}

func (a *App) clearAutoUnlockKey() {
	if !touchid.Supported {
		return
	}
	passwordLockMu.Lock()
	defer passwordLockMu.Unlock()
	_ = touchid.DeleteAutoUnlockKey()
}
