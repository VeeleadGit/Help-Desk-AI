import * as React from 'react';
import { ticketDetailStrings as strings } from '../../loc';
import { RouteLink, useRouter } from '../../shell/router';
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
      back={location.query.from === FROM_AUDIT
        ? <RouteLink to="/audit" query={lastAuditQuery()}>{strings.backToAudit}</RouteLink>
        : <RouteLink to="/tickets" query={lastListQuery(location.role)}>{strings.backToTickets}</RouteLink>}
      renderCommands={(detail, refresh) => <StaffCommands detail={detail} refresh={refresh} dialog={dialog} setDialog={setDialog} />}
      onResolve={(_detail, html) => setDialog({ name: 'resolve', html })} />
  );
};
export default StaffTicketScreen;
