insert into document_versions(firm_id,document_id,version_number,storage_path,original_filename,uploaded_by,status)
select firm_id,id,n,firm_id || '/' || id || '/' || n || '.pdf','Brief.pdf',auth.uid(),state
from documents cross join (values (1,'available'),(2,'available'),(3,'failed'),(4,'uploading')) versions(n,state);
update documents set current_version_id=(select id from document_versions where version_number=2);
insert into storage.objects(bucket_id,name) select 'legal-documents',storage_path from document_versions;
insert into communications(firm_id,client_id,matter_id,subject)
values(md5('firm')::uuid,md5('client')::uuid,md5('matter')::uuid,'Privileged correspondence');
