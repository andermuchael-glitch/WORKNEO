-- WORKNEO · armazenamento dos PDFs originais dos pedidos
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('workneo-order-pdfs','workneo-order-pdfs',false,20971520,array['application/pdf'])
on conflict (id) do update set public=false,file_size_limit=20971520,allowed_mime_types=array['application/pdf'];

drop policy if exists workneo_order_pdf_member_read on storage.objects;
create policy workneo_order_pdf_member_read on storage.objects
for select to authenticated
using (
 bucket_id='workneo-order-pdfs'
 and exists (
  select 1 from public.workneo_workspace_members m
  where m.workspace_id::text=split_part(name,'/',1)
   and m.user_id=(select auth.uid()) and m.active
 )
);

drop policy if exists workneo_order_pdf_member_insert on storage.objects;
create policy workneo_order_pdf_member_insert on storage.objects
for insert to authenticated
with check (
 bucket_id='workneo-order-pdfs'
 and exists (
  select 1 from public.workneo_workspace_members m
  where m.workspace_id::text=split_part(name,'/',1)
   and m.user_id=(select auth.uid()) and m.active
 )
);
