//go:build darwin

package touchid

import (
	"bytes"
	"os"
	"testing"
)

// 只测试钥匙串存取，不调用 Verify / ReadKeyWithBiometric，避免弹出 Touch ID。
func TestKeychainStoreExistsDelete(t *testing.T) {
	if os.Getenv("LOCKNOTE_KEYCHAIN_TEST") != "1" {
		t.Skip("set LOCKNOTE_KEYCHAIN_TEST=1 to run keychain integration test")
	}
	defer DeleteKey()
	key := []byte("0123456789abcdef0123456789abcdef")
	if err := StoreKey(key); err != nil {
		t.Fatal(err)
	}
	ok, err := HasStoredKey()
	if err != nil || !ok {
		t.Fatalf("HasStoredKey=%v err=%v", ok, err)
	}
	got, res, err := ReadKeyWithBiometric("test")
	if err != nil || res != ResultOK || !bytes.Equal(got, key) {
		t.Fatalf("read res=%v err=%v equal=%v", res, err, bytes.Equal(got, key))
	}
	if err := DeleteKey(); err != nil {
		t.Fatal(err)
	}
	ok, err = HasStoredKey()
	if err != nil || ok {
		t.Fatalf("after delete HasStoredKey=%v err=%v", ok, err)
	}
	t.Logf("availability: %v", Available())
}
