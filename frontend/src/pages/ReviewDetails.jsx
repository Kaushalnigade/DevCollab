
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../services/api";

function ReviewDetails() {
  const { reviewId } = useParams();

  const [review, setReview] = useState(null);
  const initialComments = [];

  const [comments, setComments] = useState(initialComments);
  const [newComment, setNewComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [commentError, setCommentError] = useState("");
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editedContent, setEditedContent] = useState("");
  const [commentActionError, setCommentActionError] = useState("");
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusError, setStatusError] = useState("");

  useEffect(() => {
    const fetchReview = async () => {
      setLoading(true);
      setError("");

      try {
        const response = await api.get(`/reviews/${reviewId}`);

        setReview(response.data.review);
        setComments(response.data.comments || []);
      } catch (error) {
        console.error("Failed to fetch review:", error);
        setError(
          error.response?.data?.message ||
            "Failed to load review details."
        );
      } finally {
        setLoading(false);
      }
    };

    fetchReview();
  }, [reviewId]);

  const handleAddComment = async (event) => {
    event.preventDefault();

    const content = newComment.trim();

    if (!content) {
      setCommentError("Please enter a comment.");
      return;
    }

    setSubmitting(true);
    setCommentError("");

    try {
      await api.post("/comments", {
        content,
        reviewId,
      });

      const response = await api.get(
        `/comments/review/${reviewId}`
      );

      setComments(response.data);
      setNewComment("");
    } catch (error) {
      console.error("Failed to add comment:", error);
      setCommentError(
        error.response?.data?.message ||
          "Failed to add comment. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };
  const handleEditComment = async (commentId) => {
  const content = editedContent.trim();

  if (!content) {
    setCommentActionError("Comment cannot be empty.");
    return;
  }

  try {
    setCommentActionError("");

    await api.patch(`/comments/${commentId}`, { content });

    const response = await api.get(`/comments/review/${reviewId}`);
    setComments(response.data);

    setEditingCommentId(null);
    setEditedContent("");
  } catch (error) {
    setCommentActionError(
      error.response?.data?.message || "Failed to update comment."
    );
  }
};

const handleDeleteComment = async (commentId) => {
  const confirmed = window.confirm(
    "Are you sure you want to delete this comment?"
  );

  if (!confirmed) return;

  try {
    setCommentActionError("");

    await api.delete(`/comments/${commentId}`);

    setComments((previousComments) =>
      previousComments.filter((comment) => comment._id !== commentId)
    );
  } catch (error) {
    setCommentActionError(
      error.response?.data?.message || "Failed to delete comment."
    );
  }
  {commentActionError && (
  <p className="mt-3 text-sm text-red-600">
    {commentActionError}
  </p>
)}

};
const handleStatusChange = async (event) => {
  const status = event.target.value;

  try {
    setStatusUpdating(true);
    setStatusError("");

    await api.patch(`/reviews/${reviewId}/status`, { status });

    setReview((previousReview) => ({
      ...previousReview,
      status,
    }));
  } catch (error) {
    setStatusError(
      error.response?.data?.message ||
        "Failed to update review status."
    );
  } finally {
    setStatusUpdating(false);
  }
};

  if (loading) {
    return <p className="p-6 text-gray-600">Loading review details...</p>;
  }

  if (error) {
    return <p className="p-6 text-red-600">{error}</p>;
  }

  if (!review) {
    return <p className="p-6 text-gray-600">Review not found.</p>;
  }

  return (
    <div className="space-y-6">
      {/* Review information */}
      <div>
        <h2 className="text-3xl font-bold text-gray-900">
          {review.title}
        </h2>

        <p className="mt-2 text-gray-600">
          {review.description || "No description provided."}
        </p>
      </div>

      {/* Review status */}
      <div className="rounded-xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Review Status</h3>

          <span
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              review.status === "Approved"
                ? "bg-green-100 text-green-700"
                : review.status === "Changes Requested"
                ? "bg-orange-100 text-orange-700"
                : "bg-blue-100 text-blue-700"
            }`}
          >
            {review.status || "Open"}
          </span>
          <select
            value={review.status || "Open"}
            onChange={handleStatusChange}
            disabled={statusUpdating}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm"
          >
            <option value="Open">Open</option>
            <option value="Approved">Approved</option>
            <option value="Changes Requested">Changes Requested</option>
          </select>
        </div>
        {statusError && (
          <p className="mt-3 text-sm text-red-600">{statusError}</p>
        )}

        {statusUpdating && (
          <p className="mt-2 text-sm text-gray-500">
          Updating review status...
          </p>
        )}

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg bg-gray-50 p-4">
            <p className="text-sm text-gray-500">Review ID</p>
            <p className="mt-1 break-all font-mono text-sm text-gray-800">
              {review._id}
            </p>
          </div>

          <div className="rounded-lg bg-gray-50 p-4">
            <p className="text-sm text-gray-500">Created By</p>
            <p className="mt-1 font-medium text-gray-800">
              {review.createdBy?.name || "Unknown"}
            </p>
          </div>
        </div>
      </div>

      {/* Comments section */}
      <div className="rounded-xl border bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xl font-semibold text-gray-900">
            Comments
          </h3>

          <span className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-600">
            {comments.length}
          </span>
        </div>

        {/* Add comment form */}
        <form onSubmit={handleAddComment} className="mt-5 space-y-3">
          <label
            htmlFor="review-comment"
            className="block text-sm font-medium text-gray-700"
          >
            Add a comment
          </label>

          <textarea
            id="review-comment"
            value={newComment}
            onChange={(event) => setNewComment(event.target.value)}
            placeholder="Share your feedback about this review..."
            rows={3}
            maxLength={5000}
            className="w-full rounded-lg border border-gray-300 p-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />

          {commentError && (
            <p className="text-sm text-red-600">{commentError}</p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || !newComment.trim()}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Adding..." : "Add Comment"}
            </button>
          </div>
        </form>

        {/* Existing comments */}
        <div className="mt-6 space-y-4">
          {comments.length === 0 ? (
            <div className="rounded-lg bg-gray-50 p-6 text-center">
              <p className="font-medium text-gray-700">
                No comments yet
              </p>
              <p className="mt-1 text-sm text-gray-500">
                Start the discussion by adding the first comment.
              </p>
            </div>
          ) : (
            
comments.map((comment) => (
  <div
    key={comment._id}
    className="rounded-lg border border-gray-200 p-4"
  >
    <div className="flex flex-wrap items-start justify-between gap-2">
      <p className="font-medium text-gray-900">
        {comment.createdBy?.name || "Unknown User"}
      </p>

      <p className="text-xs text-gray-500">
        {comment.createdAt
          ? new Date(comment.createdAt).toLocaleString()
          : ""}
      </p>
    </div>

    {editingCommentId === comment._id ? (
      <div className="mt-3 space-y-3">
        <textarea
          value={editedContent}
          onChange={(event) => setEditedContent(event.target.value)}
          rows={3}
          maxLength={5000}
          className="w-full rounded-lg border border-gray-300 p-3 text-sm"
        />

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleEditComment(comment._id)}
            className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white"
          >
            Save
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingCommentId(null);
              setEditedContent("");
              setCommentActionError("");
            }}
            className="rounded-lg border px-3 py-2 text-sm"
          >
            Cancel
          </button>
        </div>
      </div>
    ) : (
      <>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-gray-700">
          {comment.content}
        </p>

        <div className="mt-3 flex gap-3">
          <button
            type="button"
            onClick={() => {
              setEditingCommentId(comment._id);
              setEditedContent(comment.content);
              setCommentActionError("");
            }}
            className="text-sm font-medium text-blue-600 hover:underline"
          >
            Edit
          </button>

          <button
            type="button"
            onClick={() => handleDeleteComment(comment._id)}
            className="text-sm font-medium text-red-600 hover:underline"
          >
            Delete
          </button>
        </div>
      </>
      )}
      </div>
    ))

          )}
        </div>
      </div>
    </div>
  );
}

export default ReviewDetails;
