#include <string.h>

#include <stdlib.h>
#include <Security/Security.h>
#include <CoreFoundation/CoreFoundation.h>
#include <LocalAuthentication/LocalAuthentication.h>

// 钥匙串（传统文件型登录钥匙串）中的 Touch ID 解锁密钥。
// 注意：不使用数据保护钥匙串——它需要 Apple 开发者签名与 provisioning profile 授权的
// keychain-access-groups，本机的 ad-hoc / 自签名开发构建没有，会返回 -34018。

CFMutableDictionaryRef ln_base_query(const char *service, const char *account) {
	CFMutableDictionaryRef q = CFDictionaryCreateMutable(NULL, 0, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
	CFStringRef svc = CFStringCreateWithCString(NULL, service, kCFStringEncodingUTF8);
	CFStringRef acc = CFStringCreateWithCString(NULL, account, kCFStringEncodingUTF8);
	CFDictionarySetValue(q, kSecClass, kSecClassGenericPassword);
	CFDictionarySetValue(q, kSecAttrService, svc);
	CFDictionarySetValue(q, kSecAttrAccount, acc);
	CFDictionarySetValue(q, kSecUseDataProtectionKeychain, kCFBooleanFalse);
	CFRelease(svc);
	CFRelease(acc);
	return q;
}

// 只查询属性、不读取密钥内容；禁止弹出系统对话框。
OSStatus ln_keychain_exists(const char *service, const char *account) {
	CFMutableDictionaryRef q = ln_base_query(service, account);
	CFDictionarySetValue(q, kSecReturnAttributes, kCFBooleanTrue);
	LAContext *ctx = [[LAContext alloc] init];
	ctx.interactionNotAllowed = YES;
	CFDictionarySetValue(q, kSecUseAuthenticationContext, (__bridge const void *)ctx);
	CFTypeRef result = NULL;
	OSStatus st = SecItemCopyMatching(q, &result);
	if (result) CFRelease(result);
	[ctx release];
	CFRelease(q);
	return st;
}

OSStatus ln_keychain_delete(const char *service, const char *account) {
	CFMutableDictionaryRef q = ln_base_query(service, account);
	// 禁止弹窗：如果因为签名变化无权删除，直接返回错误，而不是弹出“输入登录钥匙串密码”对话框。
	LAContext *ctx = [[LAContext alloc] init];
	ctx.interactionNotAllowed = YES;
	CFDictionarySetValue(q, kSecUseAuthenticationContext, (__bridge const void *)ctx);
	OSStatus st = SecItemDelete(q);
	[ctx release];
	CFRelease(q);
	return st;
}

OSStatus ln_keychain_store(const char *service, const char *account, const void *data, int len) {
	OSStatus del = ln_keychain_delete(service, account);
	if (del != errSecSuccess && del != errSecItemNotFound) {
		return del;
	}
	CFMutableDictionaryRef q = ln_base_query(service, account);
	CFDataRef value = CFDataCreate(NULL, (const UInt8 *)data, len);
	CFDictionarySetValue(q, kSecValueData, value);
	CFStringRef label = CFSTR("LockNote 解锁密钥");
	CFDictionarySetValue(q, kSecAttrLabel, label);
	OSStatus st = SecItemAdd(q, NULL);
	CFRelease(value);
	CFRelease(q);
	return st;
}


// 静默读取钥匙串（不弹 Touch ID，不弹登录钥匙串密码框）。
// 用于“关闭密码”自动解锁。返回值同 ln_biometric_read。
int ln_keychain_read(const char *service, const char *account,
                             void **out, int *outLen, int *osStatus) {
	*out = NULL;
	*outLen = 0;
	*osStatus = 0;

	LAContext *ctx = [[LAContext alloc] init];
	ctx.interactionNotAllowed = YES;

	CFMutableDictionaryRef q = ln_base_query(service, account);
	CFDictionarySetValue(q, kSecReturnData, kCFBooleanTrue);
	CFDictionarySetValue(q, kSecUseAuthenticationContext, (__bridge const void *)ctx);

	CFTypeRef result = NULL;
	OSStatus st = SecItemCopyMatching(q, &result);
	CFRelease(q);
	[ctx release];

	*osStatus = (int)st;
	if (st == errSecSuccess && result != NULL) {
		CFDataRef d = (CFDataRef)result;
		int len = (int)CFDataGetLength(d);
		void *buf = malloc(len > 0 ? len : 1);
		if (len > 0) memcpy(buf, CFDataGetBytePtr(d), len);
		CFRelease(result);
		*out = buf;
		*outLen = len;
		return 0;
	}
	if (result) CFRelease(result);

	switch (st) {
	case errSecItemNotFound:
		return 3;
	case errSecUserCanceled:
		return 1;
	case errSecAuthFailed:
		return 4;
	default:
		return 5;
	}
}
// 返回值：0 成功；1 用户取消；2 Touch ID 不可用；3 钥匙串中没有密钥；
// 4 Touch ID 验证失败；5 钥匙串访问出错；6 Touch ID 被锁定（尝试次数过多）。
int ln_biometric_read(const char *service, const char *account, const char *reason,
                             void **out, int *outLen, int *osStatus) {
	*out = NULL;
	*outLen = 0;
	*osStatus = 0;

	LAContext *ctx = [[LAContext alloc] init];
	NSError *err = nil;
	if (![ctx canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&err]) {
		[ctx release];
		return 2;
	}
	// 不提供“输入密码”回退：应用自己的主密码框就是回退方式。
	ctx.localizedFallbackTitle = @"";

	CFMutableDictionaryRef q = ln_base_query(service, account);
	CFDictionarySetValue(q, kSecReturnData, kCFBooleanTrue);
	// 调用方已经先做过 Touch ID 验证。这里禁止钥匙串再弹窗：
	// 若因签名变化无权读取，直接失败，避免再弹出“输入登录钥匙串密码”对话框。
	ctx.interactionNotAllowed = YES;
	CFDictionarySetValue(q, kSecUseAuthenticationContext, (__bridge const void *)ctx);
	// 传统文件型钥匙串若需要用户确认，系统弹窗会显示 LAContext 的 localizedReason。
	ctx.localizedReason = [NSString stringWithUTF8String:reason];

	CFTypeRef result = NULL;
	OSStatus st = SecItemCopyMatching(q, &result);
	CFRelease(q);
	[ctx release];

	*osStatus = (int)st;
	if (st == errSecSuccess && result != NULL) {
		CFDataRef d = (CFDataRef)result;
		int len = (int)CFDataGetLength(d);
		void *buf = malloc(len > 0 ? len : 1);
		if (len > 0) memcpy(buf, CFDataGetBytePtr(d), len);
		// 清零钥匙串返回的数据副本
		CFRelease(result);
		*out = buf;
		*outLen = len;
		return 0;
	}
	if (result) CFRelease(result);

	switch (st) {
	case errSecItemNotFound:
		return 3;
	case errSecUserCanceled:
		return 1;
	case errSecAuthFailed:
		return 4;
	default:
		return 5;
	}
}

// 仅做 Touch ID 验证（不读钥匙串），用于开启 Touch ID 解锁前确认本人。
// 返回值：0 成功；1 取消；2 不可用；4 失败；6 锁定。
int ln_biometric_verify(const char *reason) {
	LAContext *ctx = [[LAContext alloc] init];
	NSError *err = nil;
	if (![ctx canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&err]) {
		int code = 2;
		if (err && err.code == LAErrorBiometryLockout) code = 6;
		[ctx release];
		return code;
	}
	ctx.localizedFallbackTitle = @"";
	NSString *r = [NSString stringWithUTF8String:reason];
	dispatch_semaphore_t sem = dispatch_semaphore_create(0);
	__block int result = 4;
	[ctx evaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics
	    localizedReason:r
	              reply:^(BOOL success, NSError *error) {
		if (success) {
			result = 0;
		} else if (error) {
			switch (error.code) {
			case LAErrorUserCancel:
			case LAErrorSystemCancel:
			case LAErrorAppCancel:
				result = 1;
				break;
			case LAErrorBiometryLockout:
				result = 6;
				break;
			case LAErrorBiometryNotAvailable:
			case LAErrorBiometryNotEnrolled:
				result = 2;
				break;
			default:
				result = 4;
			}
		}
		dispatch_semaphore_signal(sem);
	}];
	dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);
	dispatch_release(sem);
	[ctx release];
	return result;
}

// 可用性：0 可用；2 不可用；6 被锁定。
int ln_biometric_available(void) {
	LAContext *ctx = [[LAContext alloc] init];
	NSError *err = nil;
	BOOL ok = [ctx canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&err];
	int code = 0;
	if (!ok) {
		code = 2;
		if (err && err.code == LAErrorBiometryLockout) code = 6;
	}
	[ctx release];
	return code;
}
