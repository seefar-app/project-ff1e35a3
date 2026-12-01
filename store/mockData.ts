```ts
import type {
  Account, Budget, Category, FinancialProfile, IncomeSource, Insight, Offer, Partner,
  SavingsGoal, Subscription, Transaction, User, UserOffer,
} from '@/types';
import { supabase } from '@/lib/supabase';

/**
 * Returns the authenticated user's id from the current session, or null if
 * no session exists. Replaces the former hardcoded USER_ID constant.
 */
export async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session?.user.id ?? null;
  } catch (e) {
    console.error('[data] getCurrentUserId failed', e);
    return null;
  }
}

async function fetchRows<T>(
  label: string,
  query: PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  try {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? [];
  } catch (e) {
    console.error(`[data] ${label} failed`, e);
    return [];
  }
}

async function fetchRow<T>(
  label: string,
  query: PromiseLike<{ data: T | null; error: { message: string } | null }>,
): Promise<T | null> {
  try {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? null;
  } catch (e) {
    console.error(`[data] ${label} failed`, e);
    return null;
  }
}

// ---------------------------------------------------------------
// User profile
// ---------------------------------------------------------------

export async function fetchUser(): Promise<User | null> {
  const userId = await getCurrentUserId();
  if (!userId) return null;
  return fetchRow<User>(
    'fetchUser',
    supabase.from('users').select('*').eq('id', userId).single(),
  );
}

export async function fetchFinancialProfile(): Promise<FinancialProfile | null> {
  const userId = await getCurrentUserId();
  if (!userId) return null;
  return fetchRow<FinancialProfile>(
    'fetchFinancialProfile',
    supabase.from('financial_profiles').select('*').eq('userId', userId).maybeSingle(),
  );
}

// ---------------------------------------------------------------
// Accounts & transactions
// ---------------------------------------------------------------

export async function fetchAccounts(): Promise<Account[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<Account>(
    'fetchAccounts',
    supabase.from('accounts').select('*').eq('userId', userId).order('created_at', { ascending: true }),
  );
}

/**
 * Transactions have no userId column; ownership is enforced by RLS via accounts.userId.
 */
export async function fetchTransactions(): Promise<Transaction[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<Transaction>(
    'fetchTransactions',
    supabase.from('transactions').select('*').order('date', { ascending: false }),
  );
}

export async function fetchCategories(): Promise<Category[]> {
  return fetchRows<Category>(
    'fetchCategories',
    supabase.from('categories').select('*').order('name', { ascending: true }),
  );
}

// ---------------------------------------------------------------
// Budgets, income, savings, subscriptions
// ---------------------------------------------------------------

export async function fetchBudgets(): Promise<Budget[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<Budget>(
    'fetchBudgets',
    supabase.from('budgets').select('*').eq('userId', userId).order('month', { ascending: false }),
  );
}

export async function fetchIncomeSources(): Promise<IncomeSource[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<IncomeSource>(
    'fetchIncomeSources',
    supabase.from('income_sources').select('*').eq('userId', userId).order('nextDate', { ascending: true }),
  );
}

export async function fetchSavingsGoals(): Promise<SavingsGoal[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<SavingsGoal>(
    'fetchSavingsGoals',
    supabase.from('savings_goals').select('*').eq('userId', userId).order('deadline', { ascending: true }),
  );
}

export async function fetchSubscriptions(): Promise<Subscription[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<Subscription>(
    'fetchSubscriptions',
    supabase.from('subscriptions').select('*').eq('userId', userId).order('nextChargeDate', { ascending: true }),
  );
}

// ---------------------------------------------------------------
// Partners, offers, user offers
// ---------------------------------------------------------------

export async function fetchPartners(): Promise<Partner[]> {
  return fetchRows<Partner>(
    'fetchPartners',
    supabase.from('partners').select('*').order('name', { ascending: true }),
  );
}

export async function fetchOffers(): Promise<Offer[]> {
  return fetchRows<Offer>(
    'fetchOffers',
    supabase.from('offers').select('*').order('expiryDate', { ascending: true }),
  );
}

export async function fetchUserOffers(): Promise<UserOffer[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<UserOffer>(
    'fetchUserOffers',
    supabase.from('user_offers').select('*').eq('userId', userId).order('activatedAt', { ascending: false }),
  );
}

// ---------------------------------------------------------------
// Insights
// ---------------------------------------------------------------

export async function fetchInsights(): Promise<Insight[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];
  return fetchRows<Insight>(
    'fetchInsights',
    supabase.from('insights').select('*').eq('userId', userId).order('created_at', { ascending: false }),
  );
}
```