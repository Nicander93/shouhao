import { Bookmark, LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
export function Login({
  onSuccess,
  reauthenticate = false,
}: {
  onSuccess: () => void;
  reauthenticate?: boolean;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const Container = reauthenticate ? 'div' : 'main';
  return (
    <Container className={reauthenticate ? 'login login--reauth' : 'login'}>
      {!reauthenticate && (
        <div className="login__brand">
          <Bookmark size={26} />
          <h1>收好</h1>
        </div>
      )}
      <p>{reauthenticate ? '已填写的内容还在。输入密码后可以继续保存。' : '打开你的收藏'}</p>
      <form
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          try {
            await api.login(password);
            onSuccess();
          } catch (error) {
            setError(error instanceof Error ? error.message : '登录失败');
          } finally {
            setBusy(false);
          }
        }}
      >
        <label htmlFor="password">
          <LockKeyhole size={16} />
          访问密码
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
          readOnly={busy}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="button button--primary" disabled={busy}>
          {busy ? '正在打开…' : reauthenticate ? '继续编辑' : '打开收好'}
        </button>
      </form>
    </Container>
  );
}
