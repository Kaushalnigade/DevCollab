import { useEffect, useState } from "react";
import api from "../services/api";

function Invitations() {
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchInvitations = async () => {
      try {
        const response = await api.get("/invitations/pending");

        console.log("Pending invitations:", response.data);

        setInvitations(response.data);
      } catch (error) {
        console.error(error);

        setError(
          error.response?.data?.message ||
            "Failed to fetch invitations"
        );
      } finally {
        setLoading(false);
      }
    };

    fetchInvitations();
  }, []);
  const handleAccept = async (invitationId) => {
  try {
    const response = await api.patch(
      `/invitations/${invitationId}/accept`
    );

    console.log("Invitation accepted:", response.data);

    setInvitations((prevInvitations) =>
      prevInvitations.filter(
        (invitation) => invitation._id !== invitationId
      )
    );
  } catch (error) {
    console.error(error);

    setError(
      error.response?.data?.message ||
        "Failed to accept invitation"
    );
  }
};

const handleReject = async (invitationId) => {
  try {
    const response = await api.patch(
      `/invitations/${invitationId}/reject`
    );

    console.log("Invitation rejected:", response.data);

    setInvitations((prevInvitations) =>
      prevInvitations.filter(
        (invitation) => invitation._id !== invitationId
      )
    );
  } catch (error) {
    console.error(error);

    setError(
      error.response?.data?.message ||
        "Failed to reject invitation"
    );
  }
};

  if (loading) {
    return <p>Loading invitations...</p>;
  }

  if (error) {
    return <p className="text-red-600">{error}</p>;
  }

  return (
    <div>
      <h2 className="text-3xl font-bold">
        Invitations
      </h2>

      <div className="mt-6">
        {invitations.length === 0 ? (
          <p className="text-gray-500">
            No pending invitations.
          </p>
        ) : (
          invitations.map((invitation) => (
            <div
              key={invitation._id}
              className="rounded-lg border p-4"
            >
              <p className="font-semibold">
                {invitation.team.name}
              </p>

              <p className="text-sm text-gray-500">
                Invited by {invitation.sender.name}
              </p>
              <div className="mt-4 flex gap-3">
                <button
                    type="button"
                    onClick={() => handleAccept(invitation._id)}
                    className="rounded bg-green-600 px-4 py-2 text-white"
                >
                Accept
                </button>

                <button
                    type="button"
                    onClick={() => handleReject(invitation._id)}
                    className="rounded bg-red-600 px-4 py-2 text-white"
                >
                Reject
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteNotification(notification._id)}
                  className="mt-3 ml-2 rounded bg-red-600 px-3 py-1 text-sm text-white"
                >
                Delete
                </button>
                </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default Invitations;