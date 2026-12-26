import React, { createContext, useContext, useEffect, useState } from "react";
import { api, getAuthToken, setAuthToken } from "@/lib/api";
import {
  getCurrentSession,
  setCurrentSession,
  signInUser,
  signUpUser,
  guestUser,
  type SignInData,
  type SignUpData,
  type User,
} from "@/lib/auth";
import { initStore } from "@/lib/store";

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  loading: boolean;
  signUp: (data: SignUpData) => Promise<User>;
  signIn: (data: SignInData) => Promise<User>;
  signInWithGoogle: (payload: { credential?: string; accessToken?: string }) => Promise<{ user: User; isNewUser?: boolean }>;
  signInAsGuest: () => Promise<User>;
  signOut: () => Promise<void>;
  updateProfile: (updates: Partial<User>) => Promise<User>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadInitialSession() {
      const token = getAuthToken();
      if (token) {
        try {
          const { user: serverUser } = await api.auth.me();
          const mappedUser: User = {
            id: serverUser.id,
            name: serverUser.name,
            email: serverUser.email,
            avatar: serverUser.avatar,
            provider: serverUser.provider || "email",
            createdAt: serverUser.createdAt,
          };
          setUser(mappedUser);
          setCurrentSession(mappedUser);
          await initStore(mappedUser.id);
          setLoading(false);
          return;
        } catch {
          // Token expired or server unreachable, fallback to local session
        }
      }

      const session = getCurrentSession();
      setUser(session);
      await initStore(session ? session.id : null);
      setLoading(false);
    }

    void loadInitialSession();

    // Listen to changes in other tabs
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "fitynx_auth_session_v1") {
        const nextUser = getCurrentSession();
        setUser(nextUser);
        void initStore(nextUser ? nextUser.id : null);
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const handleSignUp = async (data: SignUpData): Promise<User> => {
    try {
      const res = await api.auth.signup(data);
      const newUser: User = {
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        avatar: res.user.avatar,
        provider: res.user.provider || "email",
        createdAt: res.user.createdAt,
      };
      setUser(newUser);
      setCurrentSession(newUser);
      await initStore(newUser.id);
      return newUser;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Fallback for static hosting (e.g. GitHub Pages returning 405/404) or offline/network errors
      if (
        msg.includes("405") ||
        msg.includes("404") ||
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError") ||
        msg.includes("Load failed")
      ) {
        console.warn("Backend API unavailable or static environment detected (405/404). Falling back to client-side storage.");
        const localUser = await signUpUser(data);
        setUser(localUser);
        await initStore(localUser.id);
        return localUser;
      }
      console.error("Sign up error:", err);
      throw err;
    }
  };

  const handleSignIn = async (data: SignInData): Promise<User> => {
    try {
      const res = await api.auth.signin(data);
      const sessionUser: User = {
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        avatar: res.user.avatar,
        provider: res.user.provider || "email",
        createdAt: res.user.createdAt,
      };
      setUser(sessionUser);
      setCurrentSession(sessionUser);
      await initStore(sessionUser.id);
      return sessionUser;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes("405") ||
        msg.includes("404") ||
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError") ||
        msg.includes("Load failed")
      ) {
        console.warn("Backend API unavailable or static environment detected (405/404). Falling back to client-side storage.");
        const localUser = await signInUser(data);
        setUser(localUser);
        await initStore(localUser.id);
        return localUser;
      }
      console.error("Sign in error:", err);
      throw err;
    }
  };

  const handleSignInWithGoogle = async (payload: {
    credential?: string;
    accessToken?: string;
  }): Promise<{ user: User; isNewUser?: boolean }> => {
    const res = await api.auth.google(payload);
    const sessionUser: User = {
      id: res.user.id,
      name: res.user.name,
      email: res.user.email,
      avatar: res.user.avatar,
      provider: "google",
      createdAt: res.user.createdAt,
    };
    setUser(sessionUser);
    setCurrentSession(sessionUser);
    await initStore(sessionUser.id);
    return { user: sessionUser, isNewUser: res.isNewUser };
  };

  const handleSignInAsGuest = async (): Promise<User> => {
    try {
      const res = await api.auth.guest();
      const sessionUser: User = {
        id: res.user.id,
        name: res.user.name,
        email: res.user.email,
        avatar: res.user.avatar,
        provider: "email",
        createdAt: res.user.createdAt,
      };
      setUser(sessionUser);
      setCurrentSession(sessionUser);
      await initStore(sessionUser.id);
      return sessionUser;
    } catch {
      const localGuest = await guestUser();
      setUser(localGuest);
      await initStore(localGuest.id);
      return localGuest;
    }
  };

  const handleSignOut = async (): Promise<void> => {
    try {
      await api.auth.signout();
    } catch {
      // ignore
    } finally {
      setAuthToken(null);
      setCurrentSession(null);
      setUser(null);
      await initStore(null);
    }
  };

  const handleUpdateProfile = async (updates: Partial<User>): Promise<User> => {
    if (!user) throw new Error("No active user");
    try {
      const res = await api.auth.updateProfile({
        name: updates.name,
        avatar: updates.avatar,
      });
      const updatedUser: User = {
        ...user,
        name: res.user.name,
        avatar: res.user.avatar,
      };
      setUser(updatedUser);
      setCurrentSession(updatedUser);
      return updatedUser;
    } catch {
      const updatedUser: User = { ...user, ...updates };
      setUser(updatedUser);
      setCurrentSession(updatedUser);
      return updatedUser;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        loading,
        signUp: handleSignUp,
        signIn: handleSignIn,
        signInWithGoogle: handleSignInWithGoogle,
        signInAsGuest: handleSignInAsGuest,
        signOut: handleSignOut,
        updateProfile: handleUpdateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
