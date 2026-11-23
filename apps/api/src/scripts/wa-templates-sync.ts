import mongoose from 'mongoose';
import { TEMPLATES } from '../modules/notifications/templates/template-registry';
import { WhatsAppTemplateSchema } from '../modules/notifications/schemas/whatsapp-template.schema';

async function syncTemplates() {
  const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
  await mongoose.connect(mongoUri);

  const TemplateModel = mongoose.model('WhatsAppTemplate', WhatsAppTemplateSchema);

  const version = process.env.WA_API_VERSION || 'v21.0';
  const wabaId = process.env.WA_BUSINESS_ACCOUNT_ID;
  const token = process.env.WA_ACCESS_TOKEN;

  console.log('--- TurfHub Meta WhatsApp Template Sync ---');
  console.log(`Target WABA ID: ${wabaId || 'MOCK_MODE'}`);

  const templateList = Object.values(TEMPLATES).filter(t => t.metaTemplateName);

  for (const def of templateList) {
    const languages: ('en' | 'hi')[] = ['en', 'hi'];

    for (const lang of languages) {
      const metaLang = lang === 'hi' ? 'hi' : 'en_US';
      const rendered = def.render('WHATSAPP' as any, lang, {
        bookingId: 'sample_id',
        bookingCode: 'SAMPLE-CODE',
        venueName: 'Sample Turf Arena',
        groundName: 'Court A',
        date: '2026-11-25',
        time: '18:00',
        totalRupees: '1000',
        customerName: 'Rahul Player',
        customerPhoneMasked: '+91 98765 ****0',
        refundRupees: '500',
        businessName: 'Apex Arena',
        reason: 'Maintenance',
        arn: '123456789',
        amountRupees: '950',
        bookingsCount: 5,
        firstBookingTime: '06:00',
        alertKey: 'sample_alert',
        title: 'Sample',
        details: 'Sample details',
        count: 1,
      });

      const components = rendered.whatsapp?.components || [];
      const templatePayload = {
        name: def.metaTemplateName,
        category: def.metaCategory,
        language: metaLang,
        components,
      };

      let metaId: string | undefined;
      let status = 'APPROVED'; // default in mock mode
      let rejectionReason: string | undefined;

      if (token && wabaId && wabaId !== 'mock_waba_id') {
        try {
          const res = await fetch(
            `https://graph.facebook.com/${version}/${wabaId}/message_templates`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(templatePayload),
            },
          );
          const resBody: any = await res.json();
          if (res.ok) {
            metaId = resBody.id;
            status = resBody.status || 'PENDING';
          } else {
            console.warn(
              `Meta API rejected template ${def.metaTemplateName} (${metaLang}):`,
              resBody.error?.message,
            );
            status = 'REJECTED';
            rejectionReason = resBody.error?.message;
          }
        } catch (err: any) {
          console.error(`Network error syncing ${def.metaTemplateName}: ${err.message}`);
          status = 'PENDING';
        }
      } else {
        console.log(`[MOCK] Registered template: ${def.metaTemplateName} (${metaLang})`);
      }

      await TemplateModel.updateOne(
        { name: def.metaTemplateName, language: metaLang },
        {
          $set: {
            name: def.metaTemplateName,
            language: metaLang,
            category: def.metaCategory,
            status,
            metaTemplateId: metaId,
            rejectionReason,
            components,
            syncedAt: new Date(),
          },
        },
        { upsert: true },
      );
    }
  }

  console.log('✅ Template sync complete.');
  await mongoose.disconnect();
}

syncTemplates().catch(err => {
  console.error('Template sync failed:', err);
  process.exit(1);
});
