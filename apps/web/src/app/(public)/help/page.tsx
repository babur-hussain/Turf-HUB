import React from 'react';
import { JsonLd } from '@/components/common/JsonLd';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/Accordion';

export const metadata = {
  title: 'Help Center & FAQs | Turf Host',
  description:
    'Frequently asked questions about slot booking, Razorpay payments, cancellation refunds, and QR code check-in on Turf Host.',
};

const FAQS = [
  {
    question: 'How do I book a slot on Turf Host?',
    answer:
      'Search for your city and sport, browse verified grounds, choose your preferred date and contiguous time slots, and click "Proceed to Checkout". You have a guaranteed 10-minute hold while you complete payment via UPI, Debit/Credit Card, or Netbanking.',
  },
  {
    question: 'What happens if my 10-minute hold timer expires?',
    answer:
      'If you do not complete payment within 10 minutes, your hold automatically expires and the slots are released back to other players to prevent slot hoarding.',
  },
  {
    question: 'How do refunds work if I cancel my booking?',
    answer:
      'Each venue defines transparent cancellation tiers (e.g. 100% refund if cancelled >24 hours prior, 50% if cancelled 12-24 hours prior). When you initiate cancellation, the exact refund amount is displayed. Approved refunds are credited directly to your original payment method in 5-7 business days.',
  },
  {
    question: 'How do I check in when I arrive at the turf?',
    answer:
      'Navigate to "My Bookings" and tap "View Entry Pass / QR". Present your digital check-in QR code to the venue counter staff. They will scan your pass to confirm your reservation.',
  },
  {
    question: 'Are there any hidden convenience fees on player bookings?',
    answer:
      'No. Turf Host charges zero convenience fees or payment surcharges to players. The price you see on the slot is the exact price you pay.',
  },
  {
    question: 'What footwear is permitted on artificial grass turfs?',
    answer:
      'Flat rubber studs or regular athletic turf shoes are recommended. Metal spikes and cricket spikes are strictly prohibited as they tear artificial turf fibers.',
  },
];

export default function HelpPage() {
  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQS.map(faq => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-3xl space-y-8">
      <JsonLd data={faqSchema} />

      <div className="text-center space-y-2">
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-foreground">
          Frequently Asked Questions
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Everything you need to know about booking, payments, and entry passes.
        </p>
      </div>

      <Accordion type="single" collapsible className="w-full space-y-3">
        {FAQS.map((faq, i) => (
          <AccordionItem
            key={i}
            value={`item-${i}`}
            className="border border-border rounded-2xl px-5 bg-card"
          >
            <AccordionTrigger className="text-sm font-bold text-foreground text-left py-4 hover:no-underline">
              {faq.question}
            </AccordionTrigger>
            <AccordionContent className="text-xs text-muted-foreground leading-relaxed pb-4">
              {faq.answer}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  );
}
