// Our own dialog: the shared Modal didn't have a footer.
export function SettingsDialog({ show, heading, close, children, footer }) {
  if (!show) return null;
  return (
    <div className="overlay" onClick={close}>
      <div className="dialog-box" onClick={(e) => e.stopPropagation()}>
        <h3 className="dialog-heading">{heading}</h3>
        <div className="dialog-content">{children}</div>
        <div className="dialog-footer">{footer}</div>
      </div>
    </div>
  );
}
