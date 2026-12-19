INDRA MART - ORDER TRACKING PATCH

Is update mein:
1. Customer ka order Supabase public.orders table mein save hota hai.
2. Customer app mein My Orders panel par Order Placed / Order Accepted / Out for Delivery / Delivered dikhta hai.
3. Admin Panel mein Accept Order, Out for Delivery aur Mark as Delivered buttons hain.
4. Status change par Supabase Realtime public token-specific channel par update bhejta hai.
5. Customer ka tracking token local device mein store hota hai; status dekhne ke liye order-status Edge Function current status fetch karti hai.

IMPORTANT:
- Supabase migration aur order-status Edge Function connected project mein deploy ho chuke hain.
- Is ZIP ko GitHub Pages ke current online repository ke root mein upload/replace karna hoga.
- Existing website/app code mein order submission pehle WhatsApp-only tha; ab order DB mein bhi save hota hai aur WhatsApp notification bhi khulta hai.
- UPI payment abhi bhi store dwara manually verify hota hai; automatic payment gateway is patch ka hissa nahi hai.
