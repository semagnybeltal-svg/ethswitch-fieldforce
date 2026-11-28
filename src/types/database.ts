export type UserRole = 'sales_rep' | 'sales_supervisor' | 'bd_manager';
export type RepStatus = 'checked_in' | 'in_field' | 'on_break' | 'checked_out';
export type MerchantStage = 'lead' | 'in_progress' | 'pending_review' | 'approved' | 'rejected' | 'pending';
export type DecisionOutcome = 'approved' | 'rejected' | 'pending';

export interface LocationRecord {
  id: string;
  code: string;
  name: string;
  region_name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  supervisor_id: string | null;
  assigned_location_id: string | null;
  monthly_merchant_target: number;
  locations?: LocationRecord | null;
}

export interface StatusHistoryRecord {
  id: string;
  rep_id: string;
  status: RepStatus;
  client_event_id: string;
  recorded_at: string;
  synced_at: string;
  latitude: number | null;
  longitude: number | null;
  distance_meters: number | null;
  within_geofence: boolean | null;
  location_verified: boolean;
  notes: string | null;
}

export interface RepLatestStatus {
  rep_id: string;
  full_name: string;
  email: string;
  assigned_location_id: string | null;
  assigned_location_name: string | null;
  region_name: string | null;
  assigned_radius_meters: number | null;
  current_status: RepStatus | null;
  last_event_at: string | null;
  last_latitude: number | null;
  last_longitude: number | null;
  last_distance_meters: number | null;
  last_within_geofence: boolean | null;
  last_location_verified: boolean | null;
}

export interface RepPerformance {
  rep_id: string;
  full_name: string;
  location_name: string | null;
  region_name: string | null;
  monthly_merchant_target: number;
  checkins_30d: number;
  in_geofence_30d: number;
  total_merchants: number;
  pending_review_count: number;
  approved_count: number;
  rejected_count: number;
  approval_rate_pct: number;
}

export interface MerchantRecord {
  id: string;
  qr_token: string;
  business_name: string;
  owner_name: string;
  phone: string;
  category: string;
  address: string | null;
  location_id: string | null;
  latitude: number | null;
  longitude: number | null;
  current_stage: MerchantStage;
  initiated_by: string;
  created_at: string;
  updated_at: string;
  initiator?: { full_name: string; email: string } | null;
}