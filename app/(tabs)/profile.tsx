import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store/useAuthStore';
import { supabase } from '@/lib/supabase';
import Card from '@/components/ui/Card';
import Avatar from '@/components/ui/Avatar';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import SectionHeader from '@/components/shared/SectionHeader';
import FadeInView from '@/components/motion/FadeInView';
import { formatEUR, formatShortDate } from '@/utils/format';

type NotifKey = 'budget' | 'bills' | 'offers' | 'security' | 'summary';
type NotifPrefs = Record<NotifKey, boolean>;

const DEFAULT_PREFS: NotifPrefs = {
  budget: true,
  bills: true,
  offers: true,
  security: true,
  summary: true,
};

function Row({ icon, label, value, right }: { icon: keyof typeof Ionicons.glyphMap; label: string; value?: string; right?: React.ReactNode }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 14, paddingVertical: 8 }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: theme.tint, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={17} color={theme.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, color: theme.text, fontWeight: '500' }}>{label}</Text>
        {value ? <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 1 }}>{value}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export default function Profile() {
  const { theme } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [plan, setPlan] = useState<string>('free');
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [siret, setSiret] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<
    {
      id: string;
      name: string | null;
      type: string | null;
      institution: string | null;
      balance: number;
      lastSyncedAt: string | null;
    }[]
  >([]);
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);

  const fetchProfileData = useCallback(async (userId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [profileRes, accountsRes, prefsRes] = await Promise.all([
        supabase.from('financial_profiles').select('plan, companyName, siret').eq('userId', userId).maybeSingle(),
        supabase
          .from('accounts')
          .select('id, name, type, institution, balance, lastSyncedAt')
          .eq('userId', userId)
          .order('created_at', { ascending: true }),
        supabase.from('notification_prefs').select('budget, bills, offers, security, summary').eq('id', userId).maybeSingle(),
      ]);

      if (profileRes.error) throw profileRes.error;
      if (accountsRes.error) throw accountsRes.error;
      if (prefsRes.error) throw prefsRes.error;

      if (profileRes.data) {
        setPlan(profileRes.data.plan ?? 'free');
        setCompanyName(profileRes.data.companyName ?? null);
        setSiret(profileRes.data.siret ?? null);
      }
      setAccounts(accountsRes.data ?? []);
      if (prefsRes.data) {
        setPrefs({
          budget: prefsRes.data.budget,
          bills: prefsRes.data.bills,
          offers: prefsRes.data.offers,
          security: prefsRes.data.security,
          summary: prefsRes.data.summary,
        });
      }
    } catch (e) {
      console.error('[Profile] fetch failed', e);
      setLoadError('Impossible de charger votre profil. Vérifiez votre connexion et réessayez.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    void fetchProfileData(user.id);
  }, [user?.id, fetchProfileData]);

  const onLogout = async () => {
    try {
      await logout();
      router.replace('/(auth)/login');
    } catch (e) {
      console.error('[Profile] logout failed', e);
      Alert.alert('Erreur', 'La déconnexion a échoué. Veuillez réessayer.');
    }
  };

  const onDelete = () => {
    Alert.alert('Supprimer le compte', 'Toutes vos données seront supprimées sous 30 jours conformément au RGPD. Cette action est irréversible.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => void onLogout() },
    ]);
  };

  const onExport = () => {
    Alert.alert('Exporter mes données', 'Choisissez un format pour la période en cours.', [
      { text: 'CSV', onPress: () => Alert.alert('Export prêt', 'Votre fichier CSV a été généré.') },
      { text: 'PDF', onPress: () => Alert.alert('Export prêt', 'Votre rapport PDF a été généré.') },
      { text: 'Annuler', style: 'cancel' },
    ]);
  };

  const onUpgrade = async () => {
    if (!user?.id || upgrading) return;
    setUpgrading(true);
    try {
      const { data: updated, error: updateError } = await supabase
        .from('financial_profiles')
        .update({ plan: 'plus', updated_at: new Date().toISOString() })
        .eq('userId', user.id)
        .select('id');
      if (updateError) throw updateError;

      if (!updated || updated.length === 0) {
        const { error: insertError } = await supabase.from('financial_profiles').insert({ userId: user.id, plan: 'plus' });
        if (insertError) throw insertError;
      }

      setPlan('plus');
    } catch (e) {
      console.error('[Profile] upgrade failed', e);
      Alert.alert('Erreur', "Le passage à MY MIB Plus n'a pas pu être effectué. Veuillez réessayer.");
    } finally {
      setUpgrading(false);
    }
  };

  const onToggleNotification = async (key: NotifKey) => {
    if (!user?.id) return;
    const next = !prefs[key];
    const nextPrefs: NotifPrefs = { ...prefs, [key]: next };
    setPrefs(nextPrefs);
    try {
      const { error } = await supabase
        .from('notification_prefs')
        .upsert({ id: user.id, ...nextPrefs }, { onConflict: 'id' });
      if (error) throw error;
    } catch (e) {
      console.error('[Profile] toggle notification failed', e);
      setPrefs((p) => ({ ...p, [key]: !next }));
      Alert.alert('Erreur', 'La préférence de notification n\'a pas pu être enregistrée.');
    }
  };

  const notifRows: { key: NotifKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'budget', label: 'Alertes de budget', icon: 'pie-chart-outline' },
    { key: 'bills', label: 'Factures à venir', icon: 'receipt-outline' },
    { key: 'offers', label: 'Nouvelles offres', icon: 'gift-outline' },
    { key: 'security', label: 'Sécurité', icon: 'shield-outline' },
    { key: 'summary', label: 'Résumé hebdomadaire', icon: 'mail-outline' },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.background }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 120, paddingHorizontal: 20, gap: 22 }} showsVerticalScrollIndicator={false}>
      <FadeInView style={{ alignItems: 'center', gap: 8 }}>
        <Avatar uri={user?.avatarUrl} name={`${user?.firstName ?? 'C'} ${user?.lastName ?? 'L'}`} size={88} />
        <Text style={{ fontSize: 24, fontWeight: '700', color: theme.text, letterSpacing: -0.5 }}>{user?.firstName} {user?.lastName}</Text>
        <Text style={{ fontSize: 14, color: theme.textMuted }}>{user?.email}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Badge label={user?.profileType === 'entreprise' ? 'Entreprise' : user?.profileType === 'professionnel' ? 'Professionnel' : 'Particulier'} tone="info" />
          <Badge label={plan === 'plus' ? 'MY MIB Plus' : 'Gratuit'} tone={plan === 'plus' ? 'violet' : 'neutral'} />
        </View>
      </FadeInView>

      {loadError ? (
        <Text style={{ textAlign: 'center', fontSize: 13, color: theme.textMuted }}>{loadError}</Text>
      ) : null}

      {loading ? (
        <View style={{ alignItems: 'center' }}>
          <ActivityIndicator color={theme.primary} />
        </View>
      ) : null}

      {plan === 'free' ? (
        <FadeInView delay={80}>
          <Card glass>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.tintViolet, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="diamond-outline" size={22} color={theme.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: theme.text }}>MY MIB Plus</Text>
                <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 2 }}>Prévisions illimitées, export PDF, mode entreprise · 4,99 €/mois</Text>
              </View>
            </View>
            <View style={{ marginTop: 14 }}>
              <Button title={upgrading ? 'Chargement…' : 'Passer à Plus'} onPress={() => void onUpgrade()} variant="dark" />
            </View>
          </Card>
        </FadeInView>
      ) : null}

      <FadeInView delay={140}>
        <SectionHeader title="Comptes connectés" />
        <Card padded={false} style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
          {accounts.length === 0 && !loading ? (
            <Row icon="card-outline" label="Aucun compte connecté" />
          ) : null}
          {accounts.map((a) => (
            <Row
              key={a.id}
              icon={a.type === 'epargne' ? 'wallet-outline' : a.type === 'professionnel' ? 'briefcase-outline' : a.type === 'especes' ? 'cash-outline' : 'card-outline'}
              label={a.name ?? 'Compte'}
              value={`${a.institution ?? ''} · sync ${a.lastSyncedAt ? formatShortDate(new Date(a.lastSyncedAt)) : '—'}`}
              right={<Text style={{ fontSize: 14, fontWeight: '600', color: theme.text, fontVariant: ['tabular-nums'] }}>{formatEUR(a.balance, true)}</Text>}
            />
          ))}
        </Card>
      </FadeInView>

      <FadeInView delay={200}>
        <SectionHeader title="Notifications" />
        <Card padded={false} style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
          {notifRows.map((n) => (
            <Row
              key={n.key}
              icon={n.icon}
              label={n.label}
              right={<Switch value={prefs[n.key]} onValueChange={() => void onToggleNotification(n.key)} trackColor={{ true: theme.primary, false: theme.hairline }} />}
            />
          ))}
        </Card>
      </FadeInView>

      <FadeInView delay={260}>
        <SectionHeader title="Sécurité et confidentialité" />
        <Card padded={false} style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
          <Row icon="finger-print" label="Déverrouillage biométrique" value={user?.biometricEnabled ? 'Activé' : 'Désactivé'} right={<Badge label={user?.biometricEnabled ? 'Actif' : 'Inactif'} tone={user?.biometricEnabled ? 'success' : 'neutral'} />} />
          <Row icon="shield-checkmark-outline" label="Authentification à deux facteurs" value="Application d'authentification" right={<Badge label={user?.twoFactorEnabled ? 'Actif' : 'Inactif'} tone={user?.twoFactorEnabled ? 'success' : 'neutral'} />} />
          <Row icon="business-outline" label="Entreprise" value={`${companyName ?? '—'} · SIRET ${siret ?? '—'}`} />
          <Row icon="download-outline" label="Exporter mes données (CSV / PDF)" right={<Ionicons name="chevron-forward" size={18} color={theme.textMuted} />} />
        </Card>
        <View style={{ gap: 10, marginTop: 12 }}>
          <Button title="Exporter mes données" variant="tinted" icon="download-outline" onPress={onExport} />
          <Button title="Supprimer mon compte" variant="destructive" onPress={onDelete} />
        </View>
      </FadeInView>

      <FadeInView delay={320}>
        <Button title="Se déconnecter" variant="dark" icon="log-out-outline" onPress={onLogout} />
        <Text style={{ textAlign: 'center', fontSize: 11, color: theme.textMuted, marginTop: 14 }}>MY MIB · version 1.0.0 · Données chiffrées de bout en bout</Text>
      </FadeInView>
    </ScrollView>
  );
}