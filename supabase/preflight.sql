-- Gad sekirite: si pwojè a gen tablo ki pote menm non men ki PA pou BN Santé,
-- nou kanpe anvan nou chanje anyen.
do $preflight$
declare spec record; found_any boolean := false; bad text[] := '{}';
begin
  for spec in select * from (values
    ('public','establishments','id,city_id,base_currency,verification,created_by'),
    ('public','cities','id,department,name'),
    ('public','branches','id,establishment_id,is_active'),
    ('public','memberships','establishment_id,user_id,role,is_active'),
    ('public','departments','establishment_id,id,name,is_active'),
    ('public','services','establishment_id,id,department_id,name,price_minor,currency'),
    ('public','patients','establishment_id,id,record_no,first_name,last_name,sex'),
    ('public','patient_access_log','establishment_id,patient_id,actor_id,action,at'),
    ('public','visits','establishment_id,id,patient_id,visit_date,ticket_no,status,priority,is_emergency'),
    ('public','vitals','establishment_id,visit_id,bp_sys,bp_dia,recorded_by,at'),
    ('public','emergency_events','establishment_id,visit_id,action,reason,actor_id,at'),
    ('public','clinical_notes','establishment_id,id,visit_id,author_id,amends,amend_reason'),
    ('public','appointments','establishment_id,id,patient_id,starts_at,status'),
    ('public','role_permissions','role,permission'),
    ('public','devices','establishment_id,is_offline_register,revoked_at'),
    ('public','plans','code,prices,max_members,features,is_active'),
    ('public','subscription_payments','establishment_id,plan_id,amount_minor,method,reference,period_start,period_end,recorded_by'),
    ('public','audit_log','establishment_id,actor_id,action,entity,entity_id,details'),
    ('public','custom_contracts','establishment_id,max_members,features'),
    ('public','member_invitations','establishment_id,email,role,invited_by,expires_at,accepted_at,revoked_at'),
    ('public','subscription_credits','source_payment_id,applied_to_payment_id,establishment_id,credit_minor'),
    ('private','platform_admins','user_id'),
    ('public','products','establishment_id,id,name,base_unit,is_regulated,tracks_expiry'),
    ('public','product_units','establishment_id,product_id,level,factor,price_minor,barcode'),
    ('public','lots','establishment_id,id,product_id,lot_number,expiry_date,on_hand'),
    ('public','stock_movements','establishment_id,product_id,lot_id,op_id,kind,delta,unit_factor,actor_id'),
    ('public','stock_receipt_costs','establishment_id,movement_id,lot_id,cost_minor,quantity'),
    ('public','count_sessions','establishment_id,id,status,created_by'),
    ('public','count_lines','establishment_id,session_id,lot_id,counted,expected,move_mark'),
    ('private','stock_ops','establishment_id,op_id,fingerprint,result'),
    ('private','counters','establishment_id,name,value'),
    ('public','sales_settings','establishment_id,max_discount_bp,tax_enabled,usd_rate'),
    ('public','customers','establishment_id,id,name,credit_limit_minor'),
    ('public','cash_sessions','establishment_id,id,opened_by,opening,closed_at,expected'),
    ('public','approval_requests','establishment_id,id,requested_by,needs,fingerprint,status'),
    ('public','sales','establishment_id,id,receipt_no,session_id,total_minor,credit_minor'),
    ('public','sale_lines','establishment_id,sale_id,line_no,product_id,unit_factor,total_minor'),
    ('public','sale_allocations','establishment_id,sale_id,line_no,lot_id,base_qty'),
    ('public','sale_costs','establishment_id,sale_id,line_no,lot_id,cost_minor'),
    ('public','sale_voids','establishment_id,sale_id,reason,voided_by'),
    ('public','sale_returns','establishment_id,id,sale_id,refund_minor,debt_part_minor'),
    ('public','return_lines','establishment_id,id,return_id,sale_id,line_no,quantity'),
    ('public','return_decisions','establishment_id,return_line_id,decision,decided_by'),
    ('public','money_moves','establishment_id,session_id,kind,method,amount_minor,htg_minor,reference'),
    ('public','customer_entries','establishment_id,customer_id,kind,amount_minor'),
    ('public','suppliers','establishment_id,id,name,status'),
    ('public','purchase_orders','establishment_id,id,no,supplier_id,status,currency'),
    ('public','po_lines','establishment_id,po_id,line_no,product_id,quantity,unit_cost_minor'),
    ('public','goods_receipts','establishment_id,id,no,supplier_id,po_id,invoice_no,total_minor'),
    ('public','receipt_lines','establishment_id,receipt_id,line_no,product_id,movement_id'),
    ('public','supplier_entries','establishment_id,id,supplier_id,kind,currency,amount_minor'),
    ('public','expenses','establishment_id,id,no,category,amount_minor,currency,spent_on'),
    ('public','expense_voids','establishment_id,expense_id,reason')
  ) s(sch, tbl, cols) loop
    if to_regclass(format('%I.%I', spec.sch, spec.tbl)) is not null then
      found_any := true;
      if exists (select 1 from unnest(string_to_array(spec.cols, ',')) c where not exists (
           select 1 from pg_catalog.pg_attribute a where a.attrelid = to_regclass(format('%I.%I', spec.sch, spec.tbl))
             and a.attname = c and not a.attisdropped)) then
        bad := bad || (spec.sch || '.' || spec.tbl);
      end if;
    end if;
  end loop;
  -- BN Santé enstale nan yon sèl tranzaksyon: si gen youn nan tablo yo, "establishments" dwe la tou.
  if found_any and to_regclass('public.establishments') is null then
    bad := bad || 'public.establishments (li manke)'::text;
  end if;
  if to_regclass('public.role_permissions') is not null and not exists (
       select 1 from pg_catalog.pg_attribute a join pg_catalog.pg_type ty on ty.oid = a.atttypid
       where a.attrelid = to_regclass('public.role_permissions') and a.attname = 'role' and ty.typname = 'member_role') then
    bad := bad || 'public.role_permissions (lòt kalite wòl)'::text;
  end if;
  if cardinality(bad) > 0 then
    raise exception 'BN Santé KANPE, anyen pa chanje. Pwojè sa a gen tablo yon lòt app oswa yon enstalasyon enkonplè: %', array_to_string(bad, ', ');
  end if;
end $preflight$;
