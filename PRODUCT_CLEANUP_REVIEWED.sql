-- INDRA MART: reviewed product catalogue cleanup
-- SAFE SCOPE: public.products only. No orders, customers, prices, charges, payment settings, policies, or store controls are changed.
-- This is a reversible soft-disable (is_active = FALSE), not a DELETE.
-- Review the accompanying PRODUCT_CLEANUP_REVIEW.csv before running.
BEGIN;

UPDATE public.products
SET is_active = FALSE, updated_at = NOW()
WHERE id IN (
  '60af8615-d3c2-4ca1-97ff-e72b20a90092',
  '62ebeef6-2f91-4c20-bda8-0355df0a2a3d',
  '6f6de178-cee9-4603-a888-f834f93833fe',
  '71fbeb89-ca70-4c05-8414-1287905e5779',
  '79be120c-49b1-4f63-8748-484d47608375',
  '7d86e057-029a-4967-9c24-e87a702de450',
  '7e08d9fd-b8ec-45a7-be63-3a2c662c21ed',
  '80512c6b-427e-4aeb-aa3a-91bd93606a97',
  '8af9e7a2-ab94-419a-9943-27d51a1cdd75',
  '8e919f79-e803-4929-a8b9-3c485bd892dc',
  '8e9f9de6-af3e-4023-ab60-c473975a2d0e',
  '8fbd06bd-a43c-4222-b05d-17c0899f83c9',
  'a2223a68-46ec-406a-9207-c245d5125bc0',
  'a2f47229-7b21-4679-ba65-902b8d026a15',
  'b1b99afc-ac7a-4049-aeab-817921a95732',
  'b61eab0e-1847-4829-83dd-b46bf6c00488',
  'bad84b9d-49a3-4a37-a01a-515c990eb062',
  'be216439-b330-42cd-b9de-f9ed9b5360b2',
  'c22ede78-55c7-4f64-b009-b3233c8fcbf6',
  'cb8a89a2-b6ef-4a1c-886b-107e1d52583a',
  'd39ce072-6185-46b1-a291-59382faa3232',
  'd524bc8d-aa47-4822-906d-87c41a8d1e47',
  'd9d40624-301a-46da-b84b-dfd3af49cdee',
  'db36d245-a1c6-4eac-b2ce-22401815dc30',
  'f9bf4976-f590-438b-a2fd-e4f7cc17a581',
  '00439ed3-e374-414c-a4eb-72fb2388938c',
  '04ccaccc-7a76-416c-8207-7338d09dee2e',
  '0ac05f58-06a1-40ee-a361-3f2ef3b5ca0d',
  '0ce65826-f829-418c-8bcc-074e434b310f',
  '0f2a7c00-8b5b-44cd-b70f-19730564a33d',
  '0f2e7ddc-af05-495c-8a6c-529dcc1d7c1a',
  '11275d21-5c47-42cc-95e3-0a470b4273f5',
  '200d36ae-8754-4528-8ffe-8f59f360b896',
  '296344ca-b1f1-485d-a426-9b5634eee6aa',
  '2a9d1952-9c47-4a84-83ee-eb0214b324c9',
  '2f7de851-1996-4718-8e8e-f172edb87fe7',
  '397e6b0a-5c07-42ea-8590-e2c715c9a80a',
  '51173dfe-4a8d-4c0e-98dd-144cdcaccf8e',
  '56b920b4-d55f-46a3-ab79-37348490ff5d',
  '587d04f5-61d0-4527-a184-06510563d638',
  'c1faabd5-3926-433f-a893-b38c75f6b270',
  '724aa570-21cc-4a95-b0ae-d850becb19dc',
  '002d72d1-149f-4a4e-ab30-600d9db96cda',
  '94daac1d-2379-4506-a760-b167f8f70182',
  'd76aa1b3-d428-4d13-aae5-0c63daa7142b',
  '92b4c05c-a611-4d19-91dd-baaa077b1f69',
  '3c907f99-fd5e-4990-b822-ba47cee47ce0',
  '119ea65e-46af-4ed7-8895-cbff7c9b176a',
  'c3ae0fb6-e3cd-4ae0-a16c-d6ba4e641809',
  '45d502d8-a5cb-4835-8cfb-352f93b5e433',
  '58f8b5eb-05a0-49d5-97a5-b1a36816865e'
)
  AND is_active = TRUE;

COMMIT;
