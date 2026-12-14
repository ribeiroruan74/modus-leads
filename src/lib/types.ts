import type { Confidence } from "@/lib/scraper/types";

export type ProductInterest = "web" | "ai" | "flow" | "integrated";
export type Priority = "low" | "medium" | "high";
export type LeadSource = "url_import" | "manual" | "csv";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "member";
  active: boolean;
  created_at: string;
}

export interface Stage {
  id: number;
  slug: string;
  name: string;
  position: number;
  is_won: boolean;
  is_lost: boolean;
}

export interface Company {
  id: string;
  name: string;
  legal_name: string | null;
  domain: string | null;
  website_url: string | null;
  description: string | null;
  segment: string | null;
  products_services: string[];
  city: string | null;
  state: string | null;
  address: string | null;
  product_interest: ProductInterest | null;
  priority: Priority;
  owner_id: string | null;
  stage_id: number;
  estimated_value: number | null;
  source: LeadSource;
  notes: string | null;
  next_action: string | null;
  next_action_at: string | null;
  do_not_contact: boolean;
  do_not_contact_reason: string | null;
  retention_review_at: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  stage_changed_at: string;
}

export interface Contact {
  id: string;
  company_id: string;
  kind: string;
  label: string | null;
  value: string;
  normalized_value: string;
  is_business: boolean;
  do_not_contact: boolean;
  source_url: string | null;
  evidence: string | null;
  confidence: Confidence | null;
  collected_at: string | null;
  created_at: string;
}

export interface Activity {
  id: string;
  company_id: string;
  type: string;
  description: string;
  occurred_at: string;
  user_id: string | null;
  responsible_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Task {
  id: string;
  company_id: string;
  title: string;
  due_at: string | null;
  assignee_id: string | null;
  status: "open" | "done";
  completed_at: string | null;
  created_at: string;
}

export interface LeadSourceRow {
  id: string;
  company_id: string;
  url: string;
  kind: string;
  http_status: number | null;
  fetched_at: string | null;
}

export interface FieldEvidenceRow {
  id: string;
  field: string;
  value: string;
  source_url: string | null;
  evidence: string | null;
  confidence: Confidence | null;
  collected_at: string;
}

export interface DashboardMetrics {
  total: number;
  new: number;
  researched: number;
  contacted: number;
  meetings: number;
  proposals: number;
  won: number;
  pipeline_value: number;
  won_value: number;
  without_value: number;
  weekly: { week: string; count: number }[];
  by_segment: { label: string; count: number }[];
  by_interest: { key: string; count: number }[];
  by_source: { key: string; count: number }[];
  funnel: { stage_id: number; name: string; reached: number; current: number }[];
}
