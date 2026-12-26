'use client';

import { Session } from '@supabase/supabase-js';
import axios from 'axios';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

import { supabase } from '@/lib/supabase';
import { privateEngageEnabled } from '@/config/demoCapabilities';
import { AuthContextType, SocialProvider, User, UserRole } from '@/types/auth';
import { startHint } from '@/utils/founderStart';

const SupabaseAuthContext = createContext<AuthContextType | undefined>(undefined);

export { SupabaseAuthContext };

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080/api';

type SupabaseAuthProviderProps = {
  children: React.ReactNode;
};

export const SupabaseAuthProvider: React.FC<SupabaseAuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [session, setSession] = useState<Session | null>(null);

  // Supabase can announce the same session through both its listener and the form response.
  const profile = useRef<{ token: string; request: Promise<User | null> } | null>(null);

  function applySession(next: Session | null) {
    const token = next?.access_token;
    if (token && profile.current?.token === token) return profile.current.request;
    setSession(next);
    if (!token) {
      profile.current = null;
      setUser(null);
      setIsLoading(false);
      return Promise.resolve(null);
    }
    const request = axios
      .get<User>(API_BASE_URL + '/users/me', {
        headers: { Authorization: 'Bearer ' + token },
        timeout: 12000,
      })
      .then(({ data }) => (data?.id ? data : null))
      .catch(() => null);
    profile.current = { token, request };
    void request.then(account => {
      if (profile.current?.request !== request) return;
      if (!account) profile.current = null;
      setUser(account);
      setIsLoading(false);
    });
    return request;
  }

  useEffect(() => {
    let pending = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: string, next: Session | null) => {
      pending = false;
      void applySession(next);
    });
    void supabase.auth
      .getSession()
      .then(({ data }: { data: { session: Session | null } }) => {
        if (pending) void applySession(data.session);
      })
      .catch(() => {
        if (pending) void applySession(null);
      });
    return () => {
      pending = false;
      profile.current = null;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!data?.session || !(await applySession(data.session)))
      throw new Error('profile_unavailable');
  };

  const signUp: AuthContextType['signUp'] = async (email, password, name) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo:
          window.location.origin + '/auth/callback' + startHint(window.location.search).suffix,
        data: name ? { first_name: name.firstName, last_name: name.lastName } : undefined,
      },
    });
    if (error) throw error;
    if (data?.session && !(await applySession(data.session)))
      throw new Error('profile_unavailable');
  };

  const signInWithOAuth = async (provider: SocialProvider): Promise<void> => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        ...(provider === 'linkedin_oidc' ? { scopes: 'openid profile email' } : {}),
      },
    });
    if (error || !data?.url) throw new Error('Could not start sign-in.');
  };

  const signOut = async (): Promise<void> => {
    setIsLoading(true);
    try {
      if (privateEngageEnabled()) {
        await import('@/features/platform/engage/privateAdapter')
          .then(({ endEngageSession }) => endEngageSession())
          .catch(() => undefined);
      }
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await applySession(null);
    } finally {
      setIsLoading(false);
    }
  };

  const hasRole = (role: UserRole | UserRole[]): boolean => {
    if (!user) return false;

    if (Array.isArray(role)) {
      return role.includes(user.role);
    }

    return user.role === role;
  };

  const refreshUser = async () => {
    profile.current = null;
    await applySession(session);
  };

  const value: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    isLoggedIn: !!user,
    signIn,
    signUp,
    signInWithOAuth,
    signOut,
    logout: signOut,
    hasRole,
    refreshUser,
  };

  return <SupabaseAuthContext.Provider value={value}>{children}</SupabaseAuthContext.Provider>;
};

export const useSupabaseAuth = (): AuthContextType => {
  const context = useContext(SupabaseAuthContext);
  if (!context) {
    throw new Error('useSupabaseAuth must be used within a SupabaseAuthProvider');
  }
  return context;
};
