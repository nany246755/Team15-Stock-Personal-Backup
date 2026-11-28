import ReturnRequests from '../ReturnsManagement/ReturnRequests.jsx';

// Owner only (see AppRoutes): return requests from every shop, waiting ones first, with Approve and Reject.
export default function ReturnApprovals() {
  return (
    <ReturnRequests
      owner
      title="Return approvals"
      subtitle="Returns sent by cashiers in every shop. Approving updates stock at once."
    />
  );
}
