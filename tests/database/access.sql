-- Synthetic principals in the disposable cluster.
insert into auth.users(id,email)
select md5(n::text)::uuid, n || '@example.invalid' from generate_series(1,4) n;
insert into firms(id,name) values (md5('firm')::uuid,'First'),(md5('other')::uuid,'Second');
insert into firm_memberships(firm_id,user_id,role,status) values
(md5('firm')::uuid,md5('1')::uuid,'owner','active'),
(md5('firm')::uuid,md5('2')::uuid,'solicitor','active'),
(md5('other')::uuid,md5('3')::uuid,'owner','active'),
(md5('firm')::uuid,md5('4')::uuid,'staff','suspended');
select set_config('request.jwt.claim.sub',md5('1')::uuid::text,false);
insert into clients(id,firm_id,name) values (md5('client')::uuid,md5('firm')::uuid,'Client');
insert into matters(id,firm_id,title,client_id) values (md5('matter')::uuid,md5('firm')::uuid,'Matter',md5('client')::uuid);
insert into documents(id,firm_id,matter_id,name) values
(md5('doc')::uuid,md5('firm')::uuid,md5('matter')::uuid,'Brief.pdf');
insert into document_versions(firm_id,document_id,version_number,storage_path,original_filename,uploaded_by,status)
select firm_id,id,n,firm_id || '/' || id || '/' || n || '.pdf','Brief.pdf',auth.uid(),state
from documents cross join (values (1,'available'),(2,'available'),(3,'failed'),(4,'uploading')) versions(n,state);
update documents set current_version_id=(select id from document_versions where version_number=2);
insert into storage.objects(bucket_id,name) select 'legal-documents',storage_path from document_versions;
insert into communications(firm_id,client_id,matter_id,subject)
values(md5('firm')::uuid,md5('client')::uuid,md5('matter')::uuid,'Privileged correspondence');
