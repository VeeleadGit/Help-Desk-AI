import * as React from 'react';
import { useRouter } from '../../shell/router';
import { WayBack } from '../../shell/wayBack';
import { FROM_AUDIT } from '../../shell/menu';
import { lastAuditQuery, lastListQuery } from './lastList';
import { StaffCommands, type TicketDialog } from './StaffCommands';
import { TicketDetailView } from './TicketDetailView';

/** `/tickets/:id` for agents and supervisors. */
const StaffTicketScreen: React.FC = () => {
  const { params, location } = useRouter();
  const [dialog, setDialog] = React.useState<TicketDialog | undefined>();
  return (
    <TicketDetailView ticketId={/^\d+$/.test(params.id ?? '') ? Number(params.id) : 0}
      back={<WayBack usual={location.query.from === FROM_AUDIT ? { to: '/audit', query: lastAuditQuery() } : { to: '/tickets', query: lastListQuery(location.role) }} />}
      renderCommands={(detail, refresh) => <StaffCommands detail={detail} refresh={refresh} dialog={dialog} setDialog={setDialog} />}
      onResolve={(_detail, html) => setDialog({ name: 'resolve', html })} />
  );
};
export default StaffTicketScreen;
