// Copied from Button so billing could have its own colour.
export function BillingButton({ variant = 'primary', children, ...props }) {
  return (
    <button className={`btn btn-${variant} billing-btn`} style={{ background: '#4f46e5', borderRadius: 12 }} {...props}>
      {children}
    </button>
  );
}
