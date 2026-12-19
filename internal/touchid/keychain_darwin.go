//go:build darwin

package touchid

/*
#cgo darwin LDFLAGS: -framework Security -framework CoreFoundation -framework LocalAuthentication -framework Foundation
#include <stdlib.h>
#include <string.h>
#include <Security/Security.h>

int ln_keychain_exists(const char *service, const char *account);
int ln_keychain_delete(const char *service, const char *account);
int ln_keychain_store(const char *service, const char *account, const void *data, int len);
int ln_keychain_read(const char *service, const char *account, void **out, int *outLen, int *osStatus);
int ln_biometric_read(const char *service, const char *account, const char *reason, void **out, int *outLen, int *osStatus);
int ln_biometric_verify(const char *reason);
int ln_biometric_available(void);
*/
import "C"

import (
	"errors"
	"fmt"
	"unsafe"
)

const (
	service = "app.locknote.touchid"
	account = "data-key"

	autoService = "app.locknote.autounlock"
	autoAccount = "data-key"
)

// Result 是 Touch ID 操作的结果分类
type Result int

const (
	ResultOK          Result = 0
	ResultCancelled   Result = 1
	ResultUnavailable Result = 2
	ResultNotFound    Result = 3
	ResultFailed      Result = 4
	ResultKeychain    Result = 5
	ResultLockout     Result = 6
)

func (r Result) String() string {
	switch r {
	case ResultOK:
		return "ok"
	case ResultCancelled:
		return "cancelled"
	case ResultUnavailable:
		return "unavailable"
	case ResultNotFound:
		return "not_found"
	case ResultFailed:
		return "failed"
	case ResultKeychain:
		return "keychain_error"
	case ResultLockout:
		return "lockout"
	}
	return "unknown"
}

// Supported 表示当前平台是否支持 Touch ID 功能
const Supported = true

// Available 返回 Touch ID 当前是否可用
func Available() Result {
	return Result(C.ln_biometric_available())
}

// HasStoredKey 检查钥匙串里是否存有解锁密钥（不会弹窗、不会读取内容）
func HasStoredKey() (bool, error) {
	svc := C.CString(service)
	acc := C.CString(account)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	st := C.ln_keychain_exists(svc, acc)
	switch st {
	case C.errSecSuccess:
		return true, nil
	case C.errSecItemNotFound:
		return false, nil
	case C.errSecInteractionNotAllowed, C.errSecAuthFailed:
		// 条目存在，但当前进程无权静默读取（例如重新编译后签名变化）
		return true, nil
	}
	return false, fmt.Errorf("keychain status %d", int(st))
}

// StoreKey 把解锁密钥写入钥匙串（覆盖旧值）
func StoreKey(key []byte) error {
	if len(key) == 0 {
		return errors.New("empty key")
	}
	svc := C.CString(service)
	acc := C.CString(account)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	st := C.ln_keychain_store(svc, acc, unsafe.Pointer(&key[0]), C.int(len(key)))
	if st != C.errSecSuccess {
		return fmt.Errorf("keychain store failed: status %d", int(st))
	}
	return nil
}

// DeleteKey 删除钥匙串里的解锁密钥
func DeleteKey() error {
	svc := C.CString(service)
	acc := C.CString(account)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	st := C.ln_keychain_delete(svc, acc)
	if st != C.errSecSuccess && st != C.errSecItemNotFound {
		return fmt.Errorf("keychain delete failed: status %d", int(st))
	}
	return nil
}

// Verify 只弹出 Touch ID 验证，不读取钥匙串
func Verify(reason string) Result {
	r := C.CString(reason)
	defer C.free(unsafe.Pointer(r))
	return Result(C.ln_biometric_verify(r))
}

// ReadKeyWithBiometric 读取钥匙串中的解锁密钥。
// 传统钥匙串若要求用户确认，系统弹窗本身就是授权步骤；调用方应先调用 Verify。
func ReadKeyWithBiometric(reason string) ([]byte, Result, error) {
	svc := C.CString(service)
	acc := C.CString(account)
	r := C.CString(reason)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	defer C.free(unsafe.Pointer(r))
	var out unsafe.Pointer
	var outLen C.int
	var osStatus C.int
	res := Result(C.ln_biometric_read(svc, acc, r, &out, &outLen, &osStatus))
	if out != nil {
		defer C.free(out)
	}
	if res != ResultOK {
		if res == ResultKeychain {
			return nil, res, fmt.Errorf("keychain status %d", int(osStatus))
		}
		return nil, res, nil
	}
	key := C.GoBytes(out, outLen)
	// 清零 C 缓冲区
	C.memset(out, 0, C.size_t(outLen))
	return key, ResultOK, nil
}

// ---- 关闭密码：自动解锁钥匙串（与 Touch ID 条目分离）----

// HasAutoUnlockKey 检查是否存有自动解锁密钥（不弹窗、不读内容）
func HasAutoUnlockKey() (bool, error) {
	svc := C.CString(autoService)
	acc := C.CString(autoAccount)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	st := C.ln_keychain_exists(svc, acc)
	switch st {
	case C.errSecSuccess:
		return true, nil
	case C.errSecItemNotFound:
		return false, nil
	case C.errSecInteractionNotAllowed, C.errSecAuthFailed:
		return true, nil
	}
	return false, fmt.Errorf("keychain status %d", int(st))
}

// StoreAutoUnlockKey 把 dataKey 写入自动解锁钥匙串（覆盖旧值）
func StoreAutoUnlockKey(key []byte) error {
	if len(key) == 0 {
		return errors.New("empty key")
	}
	svc := C.CString(autoService)
	acc := C.CString(autoAccount)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	st := C.ln_keychain_store(svc, acc, unsafe.Pointer(&key[0]), C.int(len(key)))
	if st != C.errSecSuccess {
		return fmt.Errorf("keychain store failed: status %d", int(st))
	}
	return nil
}

// DeleteAutoUnlockKey 删除自动解锁钥匙串条目
func DeleteAutoUnlockKey() error {
	svc := C.CString(autoService)
	acc := C.CString(autoAccount)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	st := C.ln_keychain_delete(svc, acc)
	if st != C.errSecSuccess && st != C.errSecItemNotFound {
		return fmt.Errorf("keychain delete failed: status %d", int(st))
	}
	return nil
}

// ReadAutoUnlockKey 静默读取自动解锁密钥（不弹 Touch ID）
func ReadAutoUnlockKey() ([]byte, Result, error) {
	svc := C.CString(autoService)
	acc := C.CString(autoAccount)
	defer C.free(unsafe.Pointer(svc))
	defer C.free(unsafe.Pointer(acc))
	var out unsafe.Pointer
	var outLen C.int
	var osStatus C.int
	res := Result(C.ln_keychain_read(svc, acc, &out, &outLen, &osStatus))
	if out != nil {
		defer C.free(out)
	}
	if res != ResultOK {
		if res == ResultKeychain {
			return nil, res, fmt.Errorf("keychain status %d", int(osStatus))
		}
		return nil, res, nil
	}
	key := C.GoBytes(out, outLen)
	C.memset(out, 0, C.size_t(outLen))
	return key, ResultOK, nil
}
