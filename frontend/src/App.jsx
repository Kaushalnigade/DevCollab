import { BrowserRouter, Routes, Route } from "react-router-dom";

import MainLayout from "./layouts/MainLayout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import AuthPage from "./pages/AuthPage";
import Register from "./pages/Register";
import Dashboard from "./pages/Dashboard";
import ProtectedRoute from "./components/ProtectedRoute";
import Teams from "./pages/Teams";
import Projects from "./pages/Projects";
import ProjectDetails from "./pages/ProjectDetails";
import TeamDetails from "./pages/TeamDetails";
import Invitations from "./pages/Invitations";
import Notifications, { NotificationHistory } from "./pages/Notifications";
import ReviewDetails from "./pages/ReviewDetails";
import Analytics from "./pages/Analytics";
import Reviews from "./pages/Reviews";
import ReviewUpload from "./pages/ReviewUpload";
import ReviewHistory from "./pages/ReviewHistory";
import Profile from "./pages/Profile";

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
