export enum UserRole {
  ADMIN = 'ADMIN',
  PRODUCT_OWNER = 'PRODUCT_OWNER',
  TEAM_MANAGER = 'TEAM_MANAGER',
  SPECIALIST = 'SPECIALIST',
  ADVISOR = 'ADVISOR',
}

export type User = {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: UserRole;
  supabaseId: string;
  createdAt: string;
  updatedAt: string;
};

export type SocialProvider = 'google' | 'apple' | 'facebook' | 'linkedin_oidc';

export type AuthContextType = {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isLoggedIn: boolean; // Add compatibility with existing code
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    name?: { firstName: string; lastName: string }
  ) => Promise<void>;
  signInWithOAuth: (provider: SocialProvider) => Promise<void>;
  signOut: () => Promise<void>;
  logout: () => Promise<void>; // Add compatibility alias
  hasRole: (role: UserRole | UserRole[]) => boolean;
  refreshUser: () => Promise<void>;
};
