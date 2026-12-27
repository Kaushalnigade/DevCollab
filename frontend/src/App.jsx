import { BrowserRouter, Routes, Route } from "react-router-dom";

import { lazy } from "react";
import MainLayout from "./layouts/MainLayout";
import Home from "./pages/Home";
import ProtectedRoute from "./components/ProtectedRoute";

const Login = lazy(() => import("./pages/Login"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const Register = lazy(() => import("./pages/Register"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Teams = lazy(() => import("./pages/Teams"));
const Projects = lazy(() => import("./pages/Projects"));
const ProjectDetails = lazy(() => import("./pages/ProjectDetails"));
const TeamDetails = lazy(() => import("./pages/TeamDetails"));
const Invitations = lazy(() => import("./pages/Invitations"));
const Notifications = lazy(() => import("./pages/Notifications"));
const ReviewDetails = lazy(() => import("./pages/ReviewDetails"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Reviews = lazy(() => import("./pages/Reviews"));
const ReviewUpload = lazy(() => import("./pages/ReviewUpload"));
const ReviewHistory = lazy(() => import("./pages/ReviewHistory"));
const Profile = lazy(() => import("./pages/Profile"));
const NotificationHistory = lazy(() =>
    import("./pages/Notifications").then(({ NotificationHistory }) => ({
        default: NotificationHistory,
    }))
);

function App() {
    return (
        <BrowserRouter>
            <Routes>
                {/* Shared layout for all application pages */}
                <Route element={<MainLayout />}>
                    {/* Public pages */}
                    <Route path="/" element={<Home />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/forgot-password" element={<AuthPage mode="recovery" />} />
                    <Route path="/register" element={<Register />} />

                    {/* Protected pages */}
                    <Route
                        path="/profile"
                        element={
                            <ProtectedRoute>
                                <Profile />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/dashboard"
                        element={
                            <ProtectedRoute>
                                <Dashboard />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/teams"
                        element={
                            <ProtectedRoute>
                                <Teams />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/teams/:teamId"
                        element={
                            <ProtectedRoute>
                                <TeamDetails />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/projects"
                        element={
                            <ProtectedRoute>
                                <Projects />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/projects/:projectId"
                        element={
                            <ProtectedRoute>
                                <ProjectDetails />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/invitations"
                        element={
                            <ProtectedRoute>
                                <Invitations />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/notifications"
                        element={
                            <ProtectedRoute>
                                <Notifications />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/notifications/history"
                        element={
                            <ProtectedRoute>
                                <NotificationHistory />
                            </ProtectedRoute>
                        }
                    />

                    <Route
                        path="/reviews"
                        element={
                            <ProtectedRoute>
                                <Reviews />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/reviews/upload"
                        element={
                            <ProtectedRoute>
                                <ReviewUpload />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/reviews/history"
                        element={
                            <ProtectedRoute>
                                <ReviewHistory />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="/reviews/:reviewId"
                        element={
                            <ProtectedRoute>
                                <ReviewDetails />
                            </ProtectedRoute>
                        }
                    />
                    <Route
                        path="analytics"
                        element={
                            <ProtectedRoute>
                                <Analytics />
                            </ProtectedRoute>
                        }
                    />
                </Route>
            </Routes>
        </BrowserRouter>
    );
}

export default App;
