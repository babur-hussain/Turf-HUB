import mongoose from 'mongoose';
import { WhatsAppTemplateSchema } from '../modules/notifications/schemas/whatsapp-template.schema';

async function printTemplateStatus() {
  const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
  await mongoose.connect(mongoUri);

  const TemplateModel = mongoose.model('WhatsAppTemplate', WhatsAppTemplateSchema);
  const templates = await TemplateModel.find({}).sort({ name: 1, language: 1 }).lean();

  console.log('\n================ TurfHub WhatsApp Templates Status ================');
  console.log(
    'Name'.padEnd(36) +
      'Lang'.padEnd(8) +
      'Category'.padEnd(12) +
      'Status'.padEnd(14) +
      'Rejection Reason',
  );
  console.log('--------------------------------------------------------------------------------');

  for (const t of templates) {
    console.log(
      (t.name || '').padEnd(36) +
        (t.language || '').padEnd(8) +
        (t.category || '').padEnd(12) +
        (t.status || '').padEnd(14) +
        (t.rejectionReason || '-'),
    );
  }
  console.log('====================================================================\n');

  await mongoose.disconnect();
}

printTemplateStatus().catch(err => {
  console.error('Failed to print template status:', err);
  process.exit(1);
});
