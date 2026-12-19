// https://github.com/JackyZhang8/locknote
package core

import (
	"errors"
	"time"
)

// ErrLocked 表示应用当前处于锁定状态
var ErrLocked = errors.New("请先解锁")

// CopyDataKey 返回内存中 dataKey 的副本（仅在已解锁时可用）。
// 供桌面端把解锁所需的密钥保存到系统钥匙串（Touch ID 解锁）使用。
// 调用方用完后应尽快清零返回的切片。
func (c *Core) CopyDataKey() ([]byte, error) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if !c.isUnlocked || len(c.dataKey) == 0 {
		return nil, ErrLocked
	}
	return append([]byte(nil), c.dataKey...), nil
}

// UnlockWithDataKey 使用已有的 dataKey 解锁（例如 Touch ID 验证通过后从钥匙串取出的密钥）。
// 会先用校验文件确认该 dataKey 属于当前密码库；不匹配时返回 (false, nil)，状态保持锁定。
func (c *Core) UnlockWithDataKey(dataKey []byte) (bool, error) {
	if len(dataKey) == 0 {
		return false, nil
	}
	ok, err := c.verifyDataKeyWithFile(dataKey)
	if err != nil {
		return false, err
	}
	if !ok {
		return false, nil
	}

	key := append([]byte(nil), dataKey...)

	c.mu.Lock()
	if c.dataKey != nil {
		for i := range c.dataKey {
			c.dataKey[i] = 0
		}
	}
	c.dataKey = key
	c.isUnlocked = true
	c.noteService.SetMasterKey(key)
	c.todoService.SetMasterKey(key)
	c.credentialService.SetMasterKey(key)
	c.attachmentService.SetMasterKey(key)
	c.lastActivity = time.Now()
	c.mu.Unlock()

	// startLockTimer 内部会获取锁，必须在释放锁后调用
	c.startLockTimer()

	return true, nil
}
