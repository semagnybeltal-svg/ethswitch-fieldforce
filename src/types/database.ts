export type UserRole = 'sales_rep' | 'sales_supervisor' | 'bd_manager';
export type RepStatus = 'checked_in' | 'in_field' | 'on_break' | 'checked_out';
export type AttendanceReviewStatus = 'pending' | 'approved' | 'flagged';
export type VisitOutcome = 'convinced' | 'follow_up' | 'not_interested';
export type IssuePriority = 'normal' | 'urgent';
export type IssueStatus = 'open' | 'in_review' | 'resolved';
export type VideoCallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'cancelled';
export type AnnouncementAudience = 'all' | 'addis' | 'regional' | 'my_team';
export type CoachingCategory =
  | 'weekly_review'
  | 'strength'
  | 'improvement'
  | 'action_plan'
  | 'attendance_coaching';
export type CoachingRating = 'exceeding' | 'on_track' | 'needs_support';
export type NotificationType =
  | 'attendance_alert'
  | 'visit_report'
  | 'field_issue'
  | 'issue_update'
  | 'merchant_decision'
  | 'video_call'
  | 'announcement'
  | 'coaching_note';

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
  daily_visit_target: number;
  weekly_visit_target: number;
  monthly_visit_target: number;
  monthly_merchant_target: number;
  locations?: LocationRecord | null;
}

export interface StaffInvitationRecord {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  supervisor_id: string | null;
  assigned_location_id: string | null;
  daily_visit_target: number;
  weekly_visit_target: number;
  monthly_visit_target: number;
  monthly_merchant_target: number;
  status: 'pending' | 'activated';
  created_at: string;
}

export interface DailyTrendPoint {
  day_date: string;
  rep_id: string;
  total_pitches: number;
  convinced_count: number;
  demos_count: number;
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
  is_late?: boolean;
  is_early_checkout?: boolean;
  review_status?: AttendanceReviewStatus;
  supervisor_note?: string | null;
  notes: string | null;
}

export interface MerchantVisitRecord {
  id: string;
  rep_id: string;
  location_id: string | null;
  business_name: string;
  business_type: string;
  contact_name: string;
  contact_phone: string | null;
  outcome: VisitOutcome;
  objection_reason: string | null;
  follow_up_date: string | null;
  communication_notes: string;
  client_location_note: string | null;
  client_maps_url: string | null;
  selected_institution: string | null;
  neutrality_declared?: boolean;
  photo_url?: string | null;
  latitude: number | null;
  longitude: number | null;
  distance_meters: number | null;
  within_geofence: boolean | null;
  same_spot_flag: boolean;
  created_at: string;
  rep?: { full_name: string; email: string } | null;
}

export interface DuplicateMerchantMatch {
  visit_id: string;
  business_name: string;
  contact_name: string;
  contact_phone: string | null;
  outcome: VisitOutcome;
  rep_name: string;
  client_location_note: string | null;
  created_at: string;
}

export interface DailyPlanRecord {
  id: string;
  rep_id: string;
  plan_date: string;
  target_area: string;
  follow_ups_scheduled: number;
  target_activations: number;
  support_required: string | null;
  neutrality_declared: boolean;
  created_at: string;
  updated_at: string;
}

export interface FieldIssueRecord {
  id: string;
  rep_id: string;
  location_id: string | null;
  category: string;
  priority: IssuePriority;
  merchant_name: string | null;
  description: string;
  status: IssueStatus;
  resolution_note: string | null;
  resolved_by: string | null;
  photo_url?: string | null;
  latitude: number | null;
  longitude: number | null;
  distance_meters: number | null;
  created_at: string;
  updated_at: string;
  rep?: { full_name: string; email: string } | null;
}

export interface VideoCallRecord {
  id: string;
  rep_id: string;
  answered_by: string | null;
  topic: string;
  priority: IssuePriority;
  status: VideoCallStatus;
  decline_note: string | null;
  resolution_note: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  created_at: string;
  updated_at: string;
  rep?: { full_name: string; email: string } | null;
  answerer?: { full_name: string; email: string } | null;
}

export interface AnnouncementReadRecord {
  announcement_id: string;
  user_id: string;
  read_at: string;
  reader?: { full_name: string; email: string } | null;
}

export interface BroadcastAnnouncementRecord {
  id: string;
  author_id: string;
  title: string;
  body: string;
  priority: IssuePriority;
  target_audience: AnnouncementAudience;
  is_active: boolean;
  created_at: string;
  author?: { full_name: string; role: UserRole } | null;
  reads?: AnnouncementReadRecord[];
}

export interface LeaderboardEntry {
  rep_id: string;
  full_name: string;
  supervisor_id: string | null;
  region_name: string;
  location_name: string;
  visits_week: number;
  weekly_visit_target: number;
  convinced_week: number;
  conversion_rate: number;
  target_pct: number;
  on_time_streak: number;
  on_time_week_days: number;
  total_checkins_week: number;
  leaderboard_score: number;
}

export interface CoachingNoteRecord {
  id: string;
  rep_id: string;
  author_id: string;
  category: CoachingCategory;
  rating: CoachingRating;
  strengths: string | null;
  improvement_areas: string | null;
  action_items: string;
  next_review_date: string | null;
  shared_with_rep?: boolean;
  rep_acknowledged_at?: string | null;
  created_at: string;
  updated_at: string;
  author?: { full_name: string; role: UserRole } | null;
  rep?: { full_name: string; email: string } | null;
}

export interface NotificationRecord {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  type: NotificationType;
  title: string;
  message: string;
  priority: IssuePriority;
  is_read: boolean;
  created_at: string;
}

export interface RepTargetPerformance {
  rep_id: string;
  full_name: string;
  email: string;
  location_name: string | null;
  region_name: string | null;
  daily_visit_target: number;
  weekly_visit_target: number;
  monthly_visit_target: number;
  monthly_merchant_target: number;
  visits_today: number;
  convinced_today: number;
  follow_ups_today: number;
  not_interested_today: number;
  same_spot_today: number;
  out_of_zone_today: number;
  visits_week: number;
  convinced_week: number;
  follow_ups_week: number;
  not_interested_week: number;
  same_spot_week: number;
  out_of_zone_week: number;
  visits_month: number;
  convinced_month: number;
  follow_ups_month: number;
  not_interested_month: number;
  same_spot_month: number;
  out_of_zone_month: number;
  open_issues_count: number;
  last_visit_at: string | null;
}

export interface RepLatestStatus {
  rep_id: string;
  full_name: string;
  email: string;
  assigned_location_id: string | null;
  assigned_location_name: string | null;
  region_name: string | null;
  assigned_radius_meters: number | null;
  last_event_id?: string | null;
  current_status: RepStatus | null;
  last_event_at: string | null;
  last_latitude: number | null;
  last_longitude: number | null;
  last_distance_meters: number | null;
  last_within_geofence: boolean | null;
  last_location_verified: boolean | null;
  last_is_late?: boolean;
  last_is_early_checkout?: boolean;
  last_review_status?: AttendanceReviewStatus;
  last_supervisor_note?: string | null;
}