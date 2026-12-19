//go:build !darwin

// Package touchid 在非 macOS 平台上只提供空实现。
package touchid

import "errors"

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
	if r == ResultOK {
		return "ok"
	}
	return "unavailable"
}

const Supported = false

func Available() Result           { return ResultUnavailable }
func HasStoredKey() (bool, error) { return false, nil }
func StoreKey(key []byte) error   { return errors.New("touch id is only supported on macOS") }
func DeleteKey() error            { return nil }
func Verify(reason string) Result { return ResultUnavailable }
func ReadKeyWithBiometric(reason string) ([]byte, Result, error) {
	return nil, ResultUnavailable, nil
}

func HasAutoUnlockKey() (bool, error) { return false, nil }
func StoreAutoUnlockKey(key []byte) error {
	return errors.New("password lock disable is only supported on macOS")
}
func DeleteAutoUnlockKey() error { return nil }
func ReadAutoUnlockKey() ([]byte, Result, error) {
	return nil, ResultUnavailable, nil
}
