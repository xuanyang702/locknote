package core

import (
	"bytes"
	"testing"
)

func TestUnlockWithDataKey(t *testing.T) {
	c, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()

	displayKey, err := c.GenerateDataKey()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.SetupPassword("secret-pass", "", displayKey); err != nil {
		t.Fatal(err)
	}

	if _, err := c.CopyDataKey(); err != nil {
		t.Fatalf("CopyDataKey while unlocked: %v", err)
	}
	key, _ := c.CopyDataKey()
	c.Lock()
	if _, err := c.CopyDataKey(); err == nil {
		t.Fatal("CopyDataKey should fail while locked")
	}

	// 错误的 dataKey 不能解锁
	wrong := bytes.Repeat([]byte{0xAB}, len(key))
	if ok, err := c.UnlockWithDataKey(wrong); err != nil || ok {
		t.Fatalf("wrong key: ok=%v err=%v", ok, err)
	}
	if c.IsUnlocked() {
		t.Fatal("should remain locked")
	}

	// 正确的 dataKey 可以解锁，且与密码解锁后的状态一致
	if ok, err := c.UnlockWithDataKey(key); err != nil || !ok {
		t.Fatalf("correct key: ok=%v err=%v", ok, err)
	}
	if !c.IsUnlocked() {
		t.Fatal("should be unlocked")
	}
	again, err := c.CopyDataKey()
	if err != nil || !bytes.Equal(again, key) {
		t.Fatalf("data key mismatch after biometric unlock: %v", err)
	}

	// 锁定状态下修改主密码后，同一个 dataKey 仍然有效
	c.Lock()
	if err := c.ChangePassword("secret-pass", "another-pass", ""); err != nil {
		t.Fatal(err)
	}
	if ok, err := c.UnlockWithDataKey(key); err != nil || !ok {
		t.Fatalf("after password change: ok=%v err=%v", ok, err)
	}
}
