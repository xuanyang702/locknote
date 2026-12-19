import { useEffect, useState } from 'react';
import { Eye, EyeOff, AlertCircle, HelpCircle, Key, Fingerprint } from 'lucide-react';
import { useStore } from '../store';
import { useI18n } from '../i18n';
import appIcon from '../assets/app-icon.png';
import * as App from '../../wailsjs/go/main/App';

type Mode = 'unlock' | 'forgot' | 'reset';

export function LockScreen() {
  const { setUnlocked } = useStore();
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>('unlock');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [hint, setHint] = useState('');
  const [showHint, setShowHint] = useState(false);

  const [dataKey, setDataKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newHint, setNewHint] = useState('');

  const [touchIDAvailable, setTouchIDAvailable] = useState(false);
  const [touchIDBusy, setTouchIDBusy] = useState(false);
  const [touchIDNotice, setTouchIDNotice] = useState('');

  const touchIDErrorText = (code: string): string => {
    switch (code) {
      case 'cancelled':
        return t.auth.touchIDCancelled;
      case 'unavailable':
        return t.auth.touchIDUnavailable;
      case 'lockout':
        return t.auth.touchIDLockout;
      case 'not_found':
        return t.auth.touchIDNotFound;
      case 'stale':
        return t.auth.touchIDStale;
      case 'keychain_error':
        return t.auth.touchIDKeychainError;
      default:
        return t.auth.touchIDFailed;
    }
  };

  const handleTouchIDUnlock = async () => {
    if (touchIDBusy) return;
    setError('');
    setTouchIDNotice('');
    setTouchIDBusy(true);
    try {
      const result = await App.UnlockWithTouchID(t.auth.touchIDReasonUnlock);
      if (result.success) {
        setUnlocked(true);
        return;
      }
      setTouchIDNotice(touchIDErrorText(result.code));
      if (result.code === 'not_found' || result.code === 'stale') {
        setTouchIDAvailable(false);
      }
    } catch (err) {
      setTouchIDNotice(`${t.auth.touchIDKeychainError}：${String(err)}`);
    } finally {
      setTouchIDBusy(false);
    }
  };

  // 若已关闭密码，锁屏出现时尝试静默自动解锁，避免卡住。
  // Touch ID 仍只在用户点击按钮后验证，不自动弹出指纹。
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const auto = await App.TryAutoUnlock();
        if (cancelled) return;
        if (auto.success) {
          setUnlocked(true);
          return;
        }
      } catch {
        // 自动解锁失败则继续显示锁屏
      }
      try {
        const status = await App.GetTouchIDStatus();
        if (cancelled) return;
        const show = status.supported && status.enabled && (status.available || status.lockout);
        setTouchIDAvailable(show);
      } catch {
        // 获取状态失败时只显示密码解锁
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUnlock = async () => {
    setError('');
    setLoading(true);

    try {
      const success = await App.Unlock(password);
      if (success) {
        setUnlocked(true);
      } else {
        setError(t.auth.wrongPassword);
      }
    } catch (err) {
      setError(`${t.auth.unlockFailed}：${String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  const handleShowHint = async () => {
    try {
      const passwordHint = await App.GetPasswordHint();
      setHint(passwordHint || t.auth.noHint);
      setShowHint(true);
    } catch (err) {
      setHint(`${t.common.error}`);
      setShowHint(true);
    }
  };

  const handleResetPassword = async () => {
    setError('');

    if (newPassword.length < 6) {
      setError(t.settings.passwordMinLength);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError(t.settings.passwordMismatch);
      return;
    }

    setLoading(true);
    try {
      await App.ResetPasswordWithDataKey(dataKey, newPassword, newHint);
      setUnlocked(true);
    } catch (err) {
      setError(`${t.auth.resetFailed}：${String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && mode === 'unlock' && password) {
      handleUnlock();
    }
  };

  return (
    <div className="h-screen flex items-center justify-center bg-background backdrop-blur-sm">
      <div className="w-full max-w-md p-8 bg-white rounded-2xl shadow-lg border border-primary-100">
        <div className="flex justify-center mb-5">
          <img
            src={appIcon}
            alt=""
            aria-hidden="true"
            className="h-20 w-20 rounded-[20px]"
          />
        </div>

        <h1
          className="mb-2 text-center text-[28px] font-bold leading-tight text-gray-900"
          style={{ fontFamily: "'SF Pro Rounded', 'SF Pro Display', 'Inter', system-ui, sans-serif" }}
        >
          LockNote
        </h1>
        <p className="text-center text-gray-500 mb-6">
          {mode === 'unlock' && t.auth.enterPassword}
          {mode === 'forgot' && t.auth.forgotPassword}
          {mode === 'reset' && t.auth.resetPassword}
        </p>

        {mode === 'unlock' && (
          <div className="space-y-4">
            <div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                  placeholder={t.auth.passwordPlaceholder}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {showHint && hint && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700">
                <span className="font-medium">{t.auth.hint}：</span> {hint}
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 text-red-500 text-sm">
                <AlertCircle className="w-4 h-4" />
                {error}
              </div>
            )}

            <button
              onClick={handleUnlock}
              disabled={loading || !password}
              className="w-full py-3 bg-accent text-white rounded-lg font-medium hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? t.common.loading : t.auth.unlock}
            </button>
            {touchIDAvailable && (
              <button
                type="button"
                onClick={handleTouchIDUnlock}
                disabled={touchIDBusy || loading}
                className="w-full py-3 border border-accent text-accent rounded-lg font-medium hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
              >
                <Fingerprint className="w-5 h-5" />
                {touchIDBusy ? t.auth.touchIDVerifying : t.auth.useTouchID}
              </button>
            )}

            {touchIDNotice && !error && (
              <div className="flex items-center gap-2 text-gray-500 text-sm">
                <Fingerprint className="w-4 h-4" />
                {touchIDNotice}
              </div>
            )}

            <div className="flex justify-between text-sm">
              <button
                onClick={handleShowHint}
                className="text-gray-500 hover:text-accent flex items-center gap-1"
              >
                <HelpCircle className="w-4 h-4" />
                {t.auth.viewHint}
              </button>
              <button
                onClick={() => setMode('forgot')}
                className="text-gray-500 hover:text-accent flex items-center gap-1"
              >
                <Key className="w-4 h-4" />
                {t.auth.forgotPassword}
              </button>
            </div>
          </div>
        )}

        {mode === 'forgot' && (
          <div className="space-y-4">
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p className="text-sm text-yellow-700">
                {t.auth.forgotDesc}
              </p>
            </div>

            <button
              onClick={() => setMode('reset')}
              className="w-full py-3 bg-accent text-white rounded-lg font-medium hover:bg-primary-600 transition-colors flex items-center justify-center gap-2"
            >
              <Key className="w-5 h-5" />
              {t.auth.resetWithDataKey}
            </button>

            <button
              onClick={() => setMode('unlock')}
              className="w-full py-2 text-gray-500 hover:text-gray-700 text-sm"
            >
              {t.auth.backToLogin}
            </button>
          </div>
        )}

        {mode === 'reset' && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.auth.dataKeyLabel}</label>
              <input
                type="text"
                value={dataKey}
                onChange={(e) => setDataKey(e.target.value)}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent font-mono tracking-wider"
                placeholder={t.auth.dataKeyFormatPlaceholder}
                maxLength={32}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.settings.newPassword}</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                placeholder={t.auth.passwordPlaceholderMin}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.settings.confirmPassword}</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                placeholder={t.auth.confirmPasswordPlaceholder}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.settings.passwordHint}</label>
              <input
                type="text"
                value={newHint}
                onChange={(e) => setNewHint(e.target.value)}
                className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
                placeholder={t.auth.passwordHintPlaceholder}
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 text-red-500 text-sm">
                <AlertCircle className="w-4 h-4" />
                {error}
              </div>
            )}

            <button
              onClick={handleResetPassword}
              disabled={loading || [...dataKey].length < 5 || [...dataKey].length > 32 || !newPassword || !confirmPassword}
              className="w-full py-3 bg-accent text-white rounded-lg font-medium hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? t.common.loading : t.auth.resetPassword}
            </button>

            <button
              onClick={() => setMode('unlock')}
              className="w-full py-2 text-gray-500 hover:text-gray-700 text-sm"
            >
              {t.auth.backToLogin}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
