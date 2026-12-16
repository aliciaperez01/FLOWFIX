
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activity_logs": {
                  Row: {
                    "action": string,"actor_id": string,"created_at": string,"details": Json | null,"entity_id": string,"entity_type": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id": string,"created_at"?: string,"details"?: Json | null,"entity_id": string,"entity_type": string,"id"?: string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string,"created_at"?: string,"details"?: Json | null,"entity_id"?: string,"entity_type"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_logs_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "address": string | null,"contact_name": string | null,"created_at": string,"email": string | null,"id": string,"is_active": boolean,"name": string,"phone": string | null,"tax_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"contact_name"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"phone"?: string | null,"tax_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"contact_name"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"phone"?: string | null,"tax_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "created_at": string,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"read_at": string | null,"recipient_id": string,"work_order_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["notification_kind"],"read_at"?: string | null,"recipient_id": string,"work_order_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["notification_kind"],"read_at"?: string | null,"recipient_id"?: string,"work_order_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_work_order_id_fkey"
      columns: ["work_order_id"]
isOneToOne: false
      referencedRelation: "work_orders"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"is_active": boolean,"is_demo": boolean,"is_owner": boolean,"role": Database["public"]['Enums']["user_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"id": string,"is_active"?: boolean,"is_demo"?: boolean,"is_owner"?: boolean,"role": Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"is_demo"?: boolean,"is_owner"?: boolean,"role"?: Database["public"]['Enums']["user_role"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"quote_lines": {
                  Row: {
                    "created_at": string,"description": string,"id": string,"position": number,"quantity": number,"quote_id": string,"service_id": string,"unit_price_cents": number,"vat_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description": string,"id"?: string,"position": number,"quantity": number,"quote_id": string,"service_id": string,"unit_price_cents": number,"vat_rate": number
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"id"?: string,"position"?: number,"quantity"?: number,"quote_id"?: string,"service_id"?: string,"unit_price_cents"?: number,"vat_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quote_lines_quote_id_fkey"
      columns: ["quote_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quote_lines_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"quotes": {
                  Row: {
                    "client_id": string,"code": string,"created_at": string,"created_by": string,"decided_at": string | null,"id": string,"notes": string | null,"sent_at": string | null,"status": Database["public"]['Enums']["quote_status"],"updated_at": string,"work_order_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"code"?: string,"created_at"?: string,"created_by": string,"decided_at"?: string | null,"id"?: string,"notes"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["quote_status"],"updated_at"?: string,"work_order_id"?: string | null
                  }
                  Update: {
                    "client_id"?: string,"code"?: string,"created_at"?: string,"created_by"?: string,"decided_at"?: string | null,"id"?: string,"notes"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["quote_status"],"updated_at"?: string,"work_order_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "quotes_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_work_order_id_fkey"
      columns: ["work_order_id"]
isOneToOne: true
      referencedRelation: "work_orders"
      referencedColumns: ["id"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "count": number,"expires_at": string,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count": number,"expires_at": string,"key": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"expires_at"?: string,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"services": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"is_active": boolean,"name": string,"unit_price_cents": number,"updated_at": string,"vat_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"unit_price_cents": number,"updated_at"?: string,"vat_rate"?: number
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"unit_price_cents"?: number,"updated_at"?: string,"vat_rate"?: number
                  }
                  Relationships: [
                    
                  ]
                },"shift_exceptions": {
                  Row: {
                    "created_at": string,"created_by": string,"date": string,"id": string,"kind": Database["public"]['Enums']["shift_exception_kind"],"reason": string | null,"shift": Database["public"]['Enums']["shift_kind"] | null,"technician_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"date": string,"id"?: string,"kind": Database["public"]['Enums']["shift_exception_kind"],"reason"?: string | null,"shift"?: Database["public"]['Enums']["shift_kind"] | null,"technician_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"date"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["shift_exception_kind"],"reason"?: string | null,"shift"?: Database["public"]['Enums']["shift_kind"] | null,"technician_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_exceptions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shift_exceptions_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    }
                  ]
                },"technician_shifts": {
                  Row: {
                    "created_at": string,"id": string,"shift": Database["public"]['Enums']["shift_kind"],"technician_id": string,"updated_at": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"shift": Database["public"]['Enums']["shift_kind"],"technician_id": string,"updated_at"?: string,"weekday": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"shift"?: Database["public"]['Enums']["shift_kind"],"technician_id"?: string,"updated_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "technician_shifts_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    }
                  ]
                },"technicians": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"phone": string | null,"profile_id": string,"specialty": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"phone"?: string | null,"profile_id": string,"specialty"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"phone"?: string | null,"profile_id"?: string,"specialty"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "technicians_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"work_order_history": {
                  Row: {
                    "changed_by": string,"created_at": string,"from_status": Database["public"]['Enums']["work_order_status"] | null,"from_technician_id": string | null,"id": string,"note": string | null,"to_status": Database["public"]['Enums']["work_order_status"],"to_technician_id": string | null,"work_order_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_by": string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["work_order_status"] | null,"from_technician_id"?: string | null,"id"?: string,"note"?: string | null,"to_status": Database["public"]['Enums']["work_order_status"],"to_technician_id"?: string | null,"work_order_id": string
                  }
                  Update: {
                    "changed_by"?: string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["work_order_status"] | null,"from_technician_id"?: string | null,"id"?: string,"note"?: string | null,"to_status"?: Database["public"]['Enums']["work_order_status"],"to_technician_id"?: string | null,"work_order_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_order_history_changed_by_fkey"
      columns: ["changed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_order_history_from_technician_id_fkey"
      columns: ["from_technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_order_history_to_technician_id_fkey"
      columns: ["to_technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_order_history_work_order_id_fkey"
      columns: ["work_order_id"]
isOneToOne: false
      referencedRelation: "work_orders"
      referencedColumns: ["id"]
    }
                  ]
                },"work_order_lines": {
                  Row: {
                    "created_at": string,"description": string,"id": string,"position": number,"quantity": number,"service_id": string,"unit_price_cents": number,"vat_rate": number,"work_order_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description": string,"id"?: string,"position": number,"quantity": number,"service_id": string,"unit_price_cents": number,"vat_rate": number,"work_order_id": string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"id"?: string,"position"?: number,"quantity"?: number,"service_id"?: string,"unit_price_cents"?: number,"vat_rate"?: number,"work_order_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_order_lines_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_order_lines_work_order_id_fkey"
      columns: ["work_order_id"]
isOneToOne: false
      referencedRelation: "work_orders"
      referencedColumns: ["id"]
    }
                  ]
                },"work_order_photos": {
                  Row: {
                    "created_at": string,"height": number,"id": string,"size_bytes": number,"storage_path": string,"technician_id": string,"width": number,"work_order_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"height": number,"id"?: string,"size_bytes": number,"storage_path": string,"technician_id": string,"width": number,"work_order_id": string
                  }
                  Update: {
                    "created_at"?: string,"height"?: number,"id"?: string,"size_bytes"?: number,"storage_path"?: string,"technician_id"?: string,"width"?: number,"work_order_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_order_photos_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_order_photos_work_order_id_fkey"
      columns: ["work_order_id"]
isOneToOne: false
      referencedRelation: "work_orders"
      referencedColumns: ["id"]
    }
                  ]
                },"work_orders": {
                  Row: {
                    "client_id": string,"code": string,"completed_at": string | null,"created_at": string,"created_by": string,"description": string | null,"id": string,"priority": Database["public"]['Enums']["work_order_priority"],"resolution_notes": string | null,"scheduled_end": string | null,"scheduled_start": string | null,"started_at": string | null,"status": Database["public"]['Enums']["work_order_status"],"technician_id": string | null,"title": string,"type": Database["public"]['Enums']["work_order_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"code"?: string,"completed_at"?: string | null,"created_at"?: string,"created_by": string,"description"?: string | null,"id"?: string,"priority"?: Database["public"]['Enums']["work_order_priority"],"resolution_notes"?: string | null,"scheduled_end"?: string | null,"scheduled_start"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["work_order_status"],"technician_id"?: string | null,"title": string,"type": Database["public"]['Enums']["work_order_type"],"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"code"?: string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string,"description"?: string | null,"id"?: string,"priority"?: Database["public"]['Enums']["work_order_priority"],"resolution_notes"?: string | null,"scheduled_end"?: string | null,"scheduled_start"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["work_order_status"],"technician_id"?: string | null,"title"?: string,"type"?: Database["public"]['Enums']["work_order_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "work_orders_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_orders_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "work_orders_technician_id_fkey"
      columns: ["technician_id"]
isOneToOne: false
      referencedRelation: "technicians"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_quote":
{ Args: { "p_description": string,"p_id": string,"p_priority": Database["public"]['Enums']["work_order_priority"],"p_scheduled_end": string,"p_scheduled_start": string,"p_title": string,"p_type": Database["public"]['Enums']["work_order_type"] }; Returns: {
              "code": string,"work_order_id": string
            }[]
                           },
"add_shift_exception":
{ Args: { "p_date": string,"p_kind": Database["public"]['Enums']["shift_exception_kind"],"p_reason": string,"p_shift": Database["public"]['Enums']["shift_kind"],"p_technician_id": string }; Returns: string
                           },
"assert_assignment_access":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"assign_work_order":
{ Args: { "p_id": string,"p_technician_id": string }; Returns: string
                           },
"assignable_technicians":
{ Args: { "p_end": string,"p_exclude_order"?: string,"p_start": string }; Returns: {
              "full_name": string,"id": string,"week_hours": number
            }[]
                           },
"assignment_problem":
{ Args: { "p_end": string,"p_exclude_order"?: string,"p_start": string,"p_technician_id": string }; Returns: string
                           },
"billing_lines_from_json":
{ Args: { "p_lines": Json }; Returns: {
              "description": string,"position": number,"quantity": number,"service_id": string,"unit_price_cents": number,"vat_rate": number
            }[]
                           },
"cancel_work_order":
{ Args: { "p_id": string }; Returns: string
                           },
"check_assignment":
{ Args: { "p_end": string,"p_exclude_order": string,"p_start": string,"p_technician_id": string }; Returns: undefined
                           },
"check_rate_limit":
{ Args: { "p_consume": boolean,"p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: {
              "limited": boolean,"retry_after": number
            }[]
                           },
"create_client":
{ Args: { "p_address": string,"p_contact_name": string,"p_email": string,"p_name": string,"p_phone": string,"p_tax_id": string }; Returns: {
              "id": string,"name": string
            }[]
                           },
"create_service":
{ Args: { "p_description": string,"p_name": string,"p_unit_price_cents": number,"p_vat_rate": number }; Returns: string
                           },
"create_work_order":
{ Args: { "p_client_id": string,"p_description": string,"p_priority": Database["public"]['Enums']["work_order_priority"],"p_scheduled_end": string,"p_scheduled_start": string,"p_technician_id": string,"p_title": string,"p_type": Database["public"]['Enums']["work_order_type"] }; Returns: {
              "code": string,"id": string
            }[]
                           },
"current_technician_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"current_user_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["user_role"]
                           },
"earnings_series":
{ Args: { "p_bucket": string,"p_from": string,"p_to": string }; Returns: {
              "bucket_start": string,"completed_count": number,"earnings_cents": number
            }[]
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_weekend_order":
{ Args: { "p_scheduled_start": string }; Returns: boolean
                           },
"list_my_work_order_history":
{ Args: { "p_work_order_id": string }; Returns: {
              "changed_by_self": boolean,"created_at": string,"from_status": Database["public"]['Enums']["work_order_status"],"from_technician_name": string,"id": string,"note": string,"technician_changed": boolean,"to_status": Database["public"]['Enums']["work_order_status"],"to_technician_name": string
            }[]
                           },
"list_users":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"email": string,"full_name": string,"id": string,"is_active": boolean,"is_owner": boolean,"role": Database["public"]['Enums']["user_role"]
            }[]
                           },
"mark_notifications_read":
{ Args: { "p_ids"?: (string)[] }; Returns: number
                           },
"register_user_profile":
{ Args: { "p_full_name": string,"p_phone": string,"p_role": Database["public"]['Enums']["user_role"],"p_specialty": string,"p_user_id": string }; Returns: string
                           },
"reject_quote":
{ Args: { "p_id": string }; Returns: string
                           },
"release_rate_limit":
{ Args: { "p_key": string }; Returns: undefined
                           },
"remove_shift_exception":
{ Args: { "p_id": string }; Returns: string
                           },
"revoke_user_sessions":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"save_quote":
{ Args: { "p_client_id": string,"p_id": string,"p_lines": Json,"p_notes": string }; Returns: {
              "code": string,"id": string
            }[]
                           },
"send_quote":
{ Args: { "p_id": string }; Returns: string
                           },
"set_client_active":
{ Args: { "p_active": boolean,"p_id": string }; Returns: string
                           },
"set_service_active":
{ Args: { "p_active": boolean,"p_id": string }; Returns: undefined
                           },
"set_technician_active":
{ Args: { "p_active": boolean,"p_id": string }; Returns: string
                           },
"set_technician_week":
{ Args: { "p_days": Json,"p_technician_id": string }; Returns: string
                           },
"set_user_active":
{ Args: { "p_active": boolean,"p_user_id": string }; Returns: string
                           },
"set_work_order_lines":
{ Args: { "p_id": string,"p_lines": Json }; Returns: string
                           },
"shift_rest_days":
{ Args: { "p_date": string,"p_technician_id": string }; Returns: number
                           },
"shift_window":
{ Args: { "p_shift": Database["public"]['Enums']["shift_kind"] }; Returns: {
              "end_time": string,"start_time": string
            }[]
                           },
"technician_shift_intervals":
{ Args: { "p_from": string,"p_technician_id": string,"p_to": string }; Returns: {
              "day": string,"ends_at": string,"starts_at": string
            }[]
                           },
"technician_shift_on":
{ Args: { "p_date": string,"p_technician_id": string }; Returns: Database["public"]['Enums']["shift_kind"]
                           },
"technician_week_hours":
{ Args: { "p_end"?: string,"p_exclude_order"?: string,"p_monday": string,"p_start"?: string,"p_technician_id": string }; Returns: number
                           },
"unread_notifications_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"update_client":
{ Args: { "p_address": string,"p_contact_name": string,"p_email": string,"p_id": string,"p_name": string,"p_phone": string,"p_tax_id": string }; Returns: string
                           },
"update_service":
{ Args: { "p_description": string,"p_id": string,"p_name": string,"p_unit_price_cents": number,"p_vat_rate": number }; Returns: undefined
                           },
"update_technician":
{ Args: { "p_full_name": string,"p_id": string,"p_phone": string,"p_specialty": string }; Returns: string
                           },
"update_work_order":
{ Args: { "p_description": string,"p_id": string,"p_priority": Database["public"]['Enums']["work_order_priority"],"p_scheduled_end": string,"p_scheduled_start": string,"p_title": string,"p_type": Database["public"]['Enums']["work_order_type"] }; Returns: string
                           },
"weekend_surcharge_cents":
{ Args: { "p_cents": number,"p_scheduled_start": string }; Returns: number
                           },
"weekend_surcharge_rate":
{ Args: Record<PropertyKey, never>; Returns: number
                           }
          }
          Enums: {
            "notification_kind": "work_order_assigned","quote_status": "draft"|"sent"|"accepted"|"rejected","shift_exception_kind": "off"|"extra","shift_kind": "morning"|"afternoon","user_role": "admin"|"technician","work_order_priority": "low"|"medium"|"high"|"urgent","work_order_status": "pending"|"assigned"|"in_progress"|"completed"|"cancelled","work_order_type": "plumbing"|"electrical"|"hvac"|"telecom"|"locksmith"|"maintenance"|"other"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "notification_kind": ["work_order_assigned"],"quote_status": ["draft", "sent", "accepted", "rejected"],"shift_exception_kind": ["off", "extra"],"shift_kind": ["morning", "afternoon"],"user_role": ["admin", "technician"],"work_order_priority": ["low", "medium", "high", "urgent"],"work_order_status": ["pending", "assigned", "in_progress", "completed", "cancelled"],"work_order_type": ["plumbing", "electrical", "hvac", "telecom", "locksmith", "maintenance", "other"]
          }
        }
} as const
