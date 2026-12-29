// Where to go after signing in: a page of this app, or the front page.
export function afterLogin(next) {
  try {
    const url = new URL(String(next || '/'), 'https://app.invalid');
    return url.origin === 'https://app.invalid' ? url.pathname.replace(/^\/+/, '/') + url.search : '/';
  } catch { return '/'; }
}
