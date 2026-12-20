export const Btn = ({ label, onClick }) => (
  <button onClick={onClick} style={{ padding: '10px 18px', background: '#2563eb', color: '#fff', border: 0, borderRadius: 4, fontSize: 15 }}>
    {label}
  </button>
);
