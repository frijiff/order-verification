// Appwrite Function: new-order-notification
// Triggered when a new order is placed

const { Client, Databases, Users, Messaging } = require('node-appwrite');

module.exports = async ({ req, res, log, error }) => {
  const client = new Client()
    .setEndpoint(process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_PROJECT_ID)
    .setKey(process.env.APPWRITE_API_KEY);

  const databases = new Databases(client);
  const users = new Users(client);
  const messaging = new Messaging(client);
  const DATABASE_ID = 'tordo_shop_db';

  try {
    // Get order ID from request
    const { orderId } = req.body || req.payload || {};

    if (!orderId) {
      return res.json({
        success: false,
        error: 'Order ID is required'
      }, 400);
    }

    log(`🔍 Processing new order notification for: ${orderId}`);

    // Get order information
    const order = await databases.getDocument(
      DATABASE_ID,
      'orders',
      orderId
    );

    // Parse order items from the products JSON field
    let orderItems = [];
    try {
      orderItems = JSON.parse(order.products || '[]');
    } catch (parseError) {
      log(`⚠️ Error parsing order products: ${parseError.message}`);
      orderItems = [];
    }

    // Get store information
    const store = await databases.getDocument(
      DATABASE_ID,
      'stores',
      order.store_id
    );

    // Get seller information
    const seller = await users.get(store.seller_id);

    // Get buyer information
    const buyer = await users.get(order.buyer_id);

    // Prepare order details for email
    const orderDetails = {
      orderId: orderId,
      createdAt: order.created_at || order.$createdAt,
      total: order.total_price,
      customerName: order.buyer_name || buyer.name || 'العميل',
      customerPhone: order.buyer_phone || 'غير محدد',
      customerAddress: `${order.buyer_address || ''}, ${order.buyer_city || ''}, ${order.buyer_delegation || ''}`.trim() || 'غير محدد',
      items: orderItems.map(item => ({
        product_name: item.name,
        quantity: item.quantity,
        price: item.price
      }))
    };

    // Send notification email
    const emailResult = await sendNewOrderEmail(
      seller.email,
      seller.name || 'البائع',
      store.name,
      orderDetails
    );

    log(`✅ New order notification sent to ${seller.email} for order ${orderId}`);

    return res.json({
      success: true,
      message: 'New order notification sent',
      orderId: orderId,
      sellerEmail: seller.email,
      emailSent: emailResult.success
    });

  } catch (err) {
    error(`❌ Error in new order notification: ${err.message}`);
    return res.json({
      success: false,
      error: err.message
    }, 500);
  }
};

// Helper function to send new order email
async function sendNewOrderEmail(email, name, storeName, orderDetails) {
  try {
    const messaging = require('node-appwrite').Messaging;
    const messagingClient = new messaging(client);

    const orderItems = orderDetails.items.map((item) =>
      `- ${item.product_name} (الكمية: ${item.quantity}) - ${item.price * item.quantity} DT`
    ).join('\n');

    const subject = `طلب جديد في متجرك - ${storeName}`;
    const textBody = `مرحباً ${name},

تهانينا! لقد تلقيت طلباً جديداً في متجرك "${storeName}".

تفاصيل الطلب:
رقم الطلب: ${orderDetails.orderId}
تاريخ الطلب: ${new Date(orderDetails.createdAt).toLocaleDateString('ar-TN')}
إجمالي المبلغ: ${orderDetails.total} DT

المنتجات المطلوبة:
${orderItems}

معلومات العميل:
الاسم: ${orderDetails.customerName}
رقم الهاتف: ${orderDetails.customerPhone}
العنوان: ${orderDetails.customerAddress}

يرجى التواصل مع العميل لترتيب التسليم والدفع.

يمكنك متابعة جميع الطلبات من خلال لوحة التحكم في قسم "الطلبات".

فريق Trustify يتمنى لك مبيعات موفقة!`;

    const htmlBody = `مرحباً ${name},

<h2>تهانينا! لقد تلقيت طلباً جديداً في متجرك "${storeName}".</h2>

<h3>تفاصيل الطلب:</h3>
<ul>
  <li><strong>رقم الطلب:</strong> ${orderDetails.orderId}</li>
  <li><strong>تاريخ الطلب:</strong> ${new Date(orderDetails.createdAt).toLocaleDateString('ar-TN')}</li>
  <li><strong>إجمالي المبلغ:</strong> ${orderDetails.total} DT</li>
</ul>

<h3>المنتجات المطلوبة:</h3>
<ul>
${orderDetails.items.map((item) =>
  `<li>${item.product_name} (الكمية: ${item.quantity}) - ${item.price * item.quantity} DT</li>`
).join('')}
</ul>

<h3>معلومات العميل:</h3>
<ul>
  <li><strong>الاسم:</strong> ${orderDetails.customerName}</li>
  <li><strong>رقم الهاتف:</strong> ${orderDetails.customerPhone}</li>
  <li><strong>العنوان:</strong> ${orderDetails.customerAddress}</li>
</ul>

<p>يرجى التواصل مع العميل لترتيب التسليم والدفع.</p>

<p>يمكنك متابعة جميع الطلبات من خلال لوحة التحكم في قسم "الطلبات".</p>

<p>فريق Trustify يتمنى لك مبيعات موفقة!</p>`;

    const message = await messaging.createEmail(
      'unique()',
      subject,
      email,
      [],
      [],
      textBody,
      htmlBody,
      false,
      'trustify mail notification 696b95050005fd815348'
    );

    return { success: true, messageId: message.$id };
  } catch (error) {
    console.error('Error sending new order email:', error);
    return { success: false, error: error.message };
  }
}