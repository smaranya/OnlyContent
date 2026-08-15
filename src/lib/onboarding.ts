export type UserRole = "creator" | "user";

export interface CreatorProfile {
  displayName: string;
  niche: string;
  onboardingComplete: boolean;
  youtubeCreatorId?: string;
  instagramCreatorId?: string;
}

export interface UserProfile {
  displayName: string;
  onboardingComplete: boolean;
}

const CREATOR_KEY = "oc_creator_profile";
const USER_KEY = "oc_user_profile";
const ROLE_KEY = "oc_selected_role";

export const CREATOR_NICHES = [
  { id: "fitness", label: "Fitness & Training", emoji: "💪" },
  { id: "nutrition", label: "Nutrition & Diet", emoji: "🥗" },
  { id: "tech", label: "Tech & Reviews", emoji: "⚡" },
  { id: "education", label: "Education", emoji: "📚" },
  { id: "lifestyle", label: "Lifestyle", emoji: "✨" },
  { id: "business", label: "Business", emoji: "📈" },
  { id: "other", label: "Something else", emoji: "🎯" },
] as const;

export function getSelectedRole(): UserRole | null {
  if (typeof window === "undefined") return null;
  const role = localStorage.getItem(ROLE_KEY);
  return role === "creator" || role === "user" ? role : null;
}

export function setSelectedRole(role: UserRole): void {
  localStorage.setItem(ROLE_KEY, role);
}

export function getCreatorProfile(): CreatorProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CREATOR_KEY);
    return raw ? (JSON.parse(raw) as CreatorProfile) : null;
  } catch {
    return null;
  }
}

export function saveCreatorProfile(profile: CreatorProfile): void {
  localStorage.setItem(CREATOR_KEY, JSON.stringify(profile));
}

export function getUserProfile(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function saveUserProfile(profile: UserProfile): void {
  localStorage.setItem(USER_KEY, JSON.stringify(profile));
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "OC";
}
