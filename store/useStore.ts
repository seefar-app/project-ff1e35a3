```ts
import { create } from 'zustand';
import * as Crypto from 'expo-crypto';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/lib/database.types';
import type {
  Account, Budget, Category, FinancialProfile, IncomeSource, Insight, NotificationPrefs, Offer,
  Partner, ProfileType, SavingsGoal, Subscription, Transaction, UserOffer,
} from '@/types';

type Tables = Database['public']['Tables'];
type Row<T extends keyof Tables> = Tables[T]['Row'];

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  budget: true,
  bills: true,
  offers: true,
  security: true,
  summary: false,
};

const nowIso = () => new Date().toISOString();

const currentMonth = () => new Date().toISOString().slice(0, 7);

const getAuthUserId = async (): Promise<string> => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const userId = data.session?.user.id;
  if (!userId) throw new Error('Session expirée. Veuillez vous reconnecter.');
  return userId;
};

const mapProfile = (r: Row<'financial_profiles'>): FinancialProfile => ({ ...r });
const mapAccount = (r: Row<'accounts'>): Account => ({ ...r });
const mapCategory = (r: Row<'categories'>): Category => ({ ...r });
const mapTransaction = (r: Row<'transactions'>): Transaction => ({ ...r });
const mapBudget = (r: Row<'budgets'>): Budget => ({ ...r });
const mapIncome = (r: Row<'income_sources'>): IncomeSource => ({ ...r });
const mapGoal = (r: Row<'savings_goals'>): SavingsGoal => ({ ...r });
const mapSubscription = (r: Row<'subscriptions'>): Subscription => ({ ...r });
const mapPartner = (r: Row<'partners'>): Partner => ({ ...r });
const mapOffer = (r: Row<'offers'>): Offer => ({ ...r });
const mapUserOffer = (r: Row<'user_offers'>): UserOffer => ({ ...r });
const mapInsight = (r: Row<'insights'>): Insight => ({ ...r });
const mapNotificationPrefs = (r: Row<'notification_prefs'>): NotificationPrefs => ({
  budget: r.budget,
  bills: r.bills,
  offers: r.offers,
  security: r.security,
  summary: r.summary,
});

const EMPTY_PROFILE = (userId: string): FinancialProfile =>
  ({
    id: '',
    userId,
    monthlyIncomeTarget: null,
    currency: 'EUR',
    companyName: null,
    siret: null,
    vatRegistered: false,
    plan: 'free',
  }) as FinancialProfile;

const upsertFinancialProfile = async (
  userId: string,
  patch: Partial<Tables['financial_profiles']['Insert']>,
): Promise<FinancialProfile> => {
  const { data: existing, error: readError } = await supabase
    .from('financial_profiles')
    .select('*')
    .eq('userId', userId)
    .maybeSingle();
  if (readError) throw readError;

  if (existing) {
    const { data, error } = await supabase
      .from('financial_profiles')
      .update({ ...patch, updated_at: nowIso() })
      .eq('id', existing.id)
      .select()
      .single();
    if (error) throw error;
    return mapProfile(data);
  }

  const { data, error } = await supabase
    .from('financial_profiles')
    .insert({ ...patch, userId })
    .select()
    .single();
  if (error) throw error;
  return mapProfile(data);
};

interface StoreState {
  isLoading: boolean;
  error: string | null;
  onboardingDone: boolean;
  profile: FinancialProfile;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  income: IncomeSource[];
  goals: SavingsGoal[];
  subscriptions: Subscription[];
  partners: Partner[];
  offers: Offer[];
  userOffers: UserOffer[];
  insights: Insight[];
  notificationPrefs: NotificationPrefs;
  dismissedInsights: string[];

  loadData: () => Promise<void>;
  refresh: () => Promise<void>;
  completeOnboarding: (profileType: ProfileType, monthlyIncome: number) => Promise<void>;
  addTransaction: (data: { amount: number; merchant: string; categoryId: string; type: 'income' | 'expense' }) => Promise<Transaction | null>;
  updateTransactionCategory: (id: string, categoryId: string) => Promise<void>;
  setBudgetAmount: (id: string, amount: number) => Promise<void>;
  addBudget: (categoryId: string, amount: number) => Promise<void>;
  addGoalContribution: (id: string, amount: number) => Promise<void>;
  activateOffer: (offerId: string) => Promise<UserOffer | null>;
  cancelSubscription: (id: string) => Promise<void>;
  toggleNotification: (key: keyof NotificationPrefs) => Promise<void>;
  setPlan: (plan: 'free' | 'plus') => Promise<void>;
  dismissInsight: (id: string) => void;
}

export const useStore = create<StoreState>((set, get) => ({
  isLoading: false,
  error: null,
  onboardingDone: false,
  profile: EMPTY_PROFILE(''),
  accounts: [],
  categories: [],
  transactions: [],
  budgets: [],
  income: [],
  goals: [],
  subscriptions: [],
  partners: [],
  offers: [],
  userOffers: [],
  insights: [],
  notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
  dismissedInsights: [],

  loadData: async () => {
    set({ isLoading: true, error: null });
    try {
      const userId = await getAuthUserId();

      const [
        profileRes,
        accountsRes,
        categoriesRes,
        transactionsRes,
        budgetsRes,
        incomeRes,
        goalsRes,
        subscriptionsRes,
        partnersRes,
        offersRes,
        userOffersRes,
        insightsRes,
        prefsRes,
      ] = await Promise.all([
        supabase.from('financial_profiles').select('*').eq('userId', userId).maybeSingle(),
        supabase.from('accounts').select('*').eq('userId', userId).order('created_at', { ascending: true }),
        supabase.from('categories').select('*'),
        supabase.from('transactions').select('*').order('date', { ascending: false }),
        supabase.from('budgets').select('*').eq('userId', userId),
        supabase.from('income_sources').select('*').eq('userId', userId),
        supabase.from('savings_goals').select('*').eq('userId', userId),
        supabase.from('subscriptions').select('*').eq('userId', userId),
        supabase.from('partners').select('*'),
        supabase.from('offers').select('*'),
        supabase.from('user_offers').select('*').eq('userId', userId),
        supabase.from('insights').select('*').eq('userId', userId),
        supabase.from('notification_prefs').select('*').eq('id', userId).maybeSingle(),
      ]);

      const firstError = [
        profileRes, accountsRes, categoriesRes, transactionsRes, budgetsRes, incomeRes,
        goalsRes, subscriptionsRes, partnersRes, offersRes, userOffersRes, insightsRes, prefsRes,
      ].find((r) => r.error)?.error;
      if (firstError) throw firstError;

      set({
        profile: profileRes.data ? mapProfile(profileRes.data) : EMPTY_PROFILE(userId),
        onboardingDone: Boolean(profileRes.data),
        accounts: (accountsRes.data ?? []).map(mapAccount),
        categories: (categoriesRes.data ?? []).map(mapCategory),
        transactions: (transactionsRes.data ?? []).map(mapTransaction),
        budgets: (budgetsRes.data ?? []).map(mapBudget),
        income: (incomeRes.data ?? []).map(mapIncome),
        goals: (goalsRes.data ?? []).map(mapGoal),
        subscriptions: (subscriptionsRes.data ?? []).map(mapSubscription),
        partners: (partnersRes.data ?? []).map(mapPartner),
        offers: (offersRes.data ?? []).map(mapOffer),
        userOffers: (userOffersRes.data ?? []).map(mapUserOffer),
        insights: (insightsRes.data ?? []).map(mapInsight),
        notificationPrefs: prefsRes.data ? mapNotificationPrefs(prefsRes.data) : DEFAULT_NOTIFICATION_PREFS,
        isLoading: false,
      });
    } catch (e) {
      console.warn('[useStore.loadData]', e);
      set({ isLoading: false, error: 'Impossible de charger vos données.' });
    }
  },

  refresh: async () => {
    try {
      const userId = await getAuthUserId();
      const { data, error } = await supabase
        .from('accounts')
        .update({ lastSyncedAt: nowIso(), updated_at: nowIso() })
        .eq('userId', userId)
        .select();
      if (error) throw error;
      set({ accounts: (data ?? []).map(mapAccount) });
    } catch (e) {
      console.warn('[useStore.refresh]', e);
      set({ error: 'Actualisation impossible.' });
    }
  },

  completeOnboarding: async (profileType, monthlyIncome) => {
    try {
      const userId = await getAuthUserId();

      const { error: userError } = await supabase
        .from('users')
        .update({ profileType })
        .eq('id', userId);
      if (userError) throw userError;

      const profile = await upsertFinancialProfile(userId, { monthlyIncomeTarget: monthlyIncome });
      set({ onboardingDone: true, profile, error: null });
    } catch (e) {
      console.warn('[useStore.completeOnboarding]', e);
      set({ error: 'Configuration impossible.' });
    }
  },

  addTransaction: async ({ amount, merchant, categoryId, type }) => {
    try {
      const accountId = get().accounts[0]?.id;
      if (!accountId) throw new Error('Aucun compte bancaire.');

      const date = nowIso();
      const { data: txData, error: txError } = await supabase
        .from('transactions')
        .insert({
          accountId,
          amount,
          currency: 'EUR',
          type,
          merchant,
          categoryId,
          date,
          status: 'categorized',
          receiptUrl: null,
          notes: '',
        })
        .select()
        .single();
      if (txError) throw txError;

      const tx = mapTransaction(txData);
      let budgets = get().budgets;

      if (type === 'expense') {
        const budget = budgets.find((b) => b.categoryId === categoryId);
        if (budget) {
          const { data: budgetData, error: budgetError } = await supabase
            .from('budgets')
            .update({ spentAmount: budget.spentAmount + amount, updated_at: nowIso() })
            .eq('id', budget.id)
            .select()
            .single();
          if (budgetError) throw budgetError;
          const updated = mapBudget(budgetData);
          budgets = budgets.map((b) => (b.id === budget.id ? updated : b));
        }
      }

      set({ transactions: [tx, ...get().transactions], budgets, error: null });
      return tx;
    } catch (e) {
      console.warn('[useStore.addTransaction]', e);
      set({ error: "Impossible d'ajouter la transaction." });
      return null;
    }
  },

  updateTransactionCategory: async (id, categoryId) => {
    try {
      const { data, error } = await supabase
        .from('transactions')
        .update({ categoryId, status: 'categorized', updated_at: nowIso() })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      const updated = mapTransaction(data);
      set({ transactions: get().transactions.map((t) => (t.id === id ? updated : t)) });
    } catch (e) {
      console.warn('[useStore.updateTransactionCategory]', e);
      set({ error: 'Modification impossible.' });
    }
  },

  setBudgetAmount: async (id, amount) => {
    try {
      const { data, error } = await supabase
        .from('budgets')
        .update({ allocatedAmount: amount, updated_at: nowIso() })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      const updated = mapBudget(data);
      set({ budgets: get().budgets.map((b) => (b.id === id ? updated : b)) });
    } catch (e) {
      console.warn('[useStore.setBudgetAmount]', e);
      set({ error: 'Modification impossible.' });
    }
  },

  addBudget: async (categoryId, amount) => {
    try {
      const userId = await getAuthUserId();
      if (get().budgets.some((b) => b.categoryId === categoryId)) return;

      const { data, error } = await supabase
        .from('budgets')
        .insert({
          userId,
          month: currentMonth(),
          categoryId,
          allocatedAmount: amount,
          alertThresholds: [75, 90, 100],
        })
        .select()
        .single();
      if (error) throw error;

      set({ budgets: [...get().budgets, mapBudget(data)], error: null });
    } catch (e) {
      console.warn('[useStore.addBudget]', e);
      set({ error: 'Création impossible.' });
    }
  },

  addGoalContribution: async (id, amount) => {
    try {
      const goal = get().goals.find((g) => g.id === id);
      if (!goal) throw new Error('Objectif introuvable.');

      const current = Math.min(goal.targetAmount, goal.currentAmount + amount);
      const status = current >= goal.targetAmount ? 'atteint' : goal.status;

      const { data, error } = await supabase
        .from('savings_goals')
        .update({ currentAmount: current, status, updated_at: nowIso() })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;

      const updated = mapGoal(data);
      set({ goals: get().goals.map((g) => (g.id === id ? updated : g)) });
    } catch (e) {
      console.warn('[useStore.addGoalContribution]', e);
      set({ error: 'Versement impossible.' });
    }
  },

  activateOffer: async (offerId) => {
    try {
      const userId = await getAuthUserId();

      const existing = get().userOffers.find((u) => u.offerId === offerId);
      if (existing) return existing;

      const redemptionCode = `MIB-${Crypto.randomUUID().slice(0, 4).toUpperCase()}-${Crypto.randomUUID().slice(0, 4).toUpperCase()}`;

      const { data, error } = await supabase
        .from('user_offers')
        .insert({
          userId,
          offerId,
          status: 'activated',
          activatedAt: nowIso(),
          redemptionCode,
        })
        .select()
        .single();
      if (error) throw error;

      const uo = mapUserOffer(data);
      set({ userOffers: [uo, ...get().userOffers], error: null });
      return uo;
    } catch (e) {
      console.warn('[useStore.activateOffer]', e);
      set({ error: 'Activation impossible.' });
      return null;
    }
  },

  cancelSubscription: async (id) => {
    try {
      const { data, error } = await supabase
        .from('subscriptions')
        .update({ status: 'cancelled', updated_at: nowIso() })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;

      const updated = mapSubscription(data);
      set({ subscriptions: get().subscriptions.map((s) => (s.id === id ? updated : s)) });
    } catch (e) {
      console.warn('[useStore.cancelSubscription]', e);
      set({ error: 'Action impossible.' });
    }
  },

  toggleNotification: async (key) => {
    try {
      const userId = await getAuthUserId();
      const prefs = get().notificationPrefs;
      const next = !prefs[key];

      const { data, error } = await supabase
        .from('notification_prefs')
        .upsert({ id: userId, [key]: next, updated_at: nowIso() }, { onConflict: 'id' })
        .select()
        .single();
      if (error) throw error;

      set({ notificationPrefs: mapNotificationPrefs(data), error: null });
    } catch (e) {
      console.warn('[useStore.toggleNotification]', e);
      set({ error: 'Modification impossible.' });
    }
  },

  setPlan: async (plan) => {
    try {
      const userId = await getAuthUserId();
      const profile = await upsertFinancialProfile(userId, { plan });
      set({ profile, error: null });
    } catch (e) {
      console.warn('[useStore.setPlan]', e);
      set({ error: 'Abonnement impossible.' });
    }
  },

  dismissInsight: (id) => set({ dismissedInsights: [...get().dismissedInsights, id] }),
}));

export const selectors = {
  totalBalance: (s: StoreState) => s.accounts.reduce((sum, a) => sum + a.balance, 0),
  monthIncome: (s: StoreState) => s.transactions.filter((t) => t.type === 'income').reduce((sum, t) => sum + t.amount, 0),
  monthExpenses: (s: StoreState) => s.transactions.filter((t) => t.type === 'expense').reduce((sum, t) => sum + t.amount, 0),
};
```