import { Button } from '../components/ui/Button';
import { Pill } from '../components/ui/Pill';
import { Btn } from '../features/team/Btn';
import { MemberBadge } from '../features/team/MemberBadge';
import { BillingButton } from '../features/billing/BillingButton';
import { SettingsDialog } from '../features/settings/SettingsDialog';

export default function TeamPage({ members, invoices }) {
  return (
    <main>
      <header className="page-header">
        <h1>Team and billing</h1>
        <Button>Invite member</Button>
        <Btn label="Export members" />
        <BillingButton>Update payment method</BillingButton>
        <button style={{ color: '#7c3aed' }}>Help</button>
      </header>
      <select name="role-filter"><option>All roles</option><option>Admin</option></select>
      <table>
        <tbody>
          {members.map((m) => (
            <tr key={m.id}>
              <td>{m.name}</td>
              <td><MemberBadge role={m.role} /></td>
              <td><Pill tone="success">{m.status}</Pill></td>
            </tr>
          ))}
        </tbody>
      </table>
      <SettingsDialog show={false} heading="Billing settings" />
    </main>
  );
}
