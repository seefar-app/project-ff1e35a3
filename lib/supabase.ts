import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const supabaseUrl = 'https://agntjclmyumrzyhtwowb.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFnbnRqY2xteXVtcnp5aHR3b3diIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxMjMzMzgsImV4cCI6MjExMTY5OTMzOH0.YCswh5jsinCWvRt1mmt7PgQpGavbXr_WC2GnSWjTbNI';

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
