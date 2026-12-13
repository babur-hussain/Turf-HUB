import React from 'react';
import { Mail, Phone, MapPin } from 'lucide-react';

export const metadata = {
  title: 'Contact Us | Turf Host',
  description:
    'Get in touch with the Turf Host team for player support, venue partnerships, or technical inquiries.',
};

export default function ContactPage() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-12 max-w-4xl space-y-12">
      <div className="text-center space-y-3">
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-foreground">
          We&apos;re Here to Help
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground max-w-lg mx-auto">
          Have questions about a match booking, cancellation refund, or listing your venue? Reach
          out to our team.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-6 rounded-3xl bg-card border border-border space-y-4">
          <h2 className="text-lg font-bold text-foreground">Contact Information</h2>

          <div className="space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-foreground block">Email Support</span>
                <span className="text-muted-foreground">support@turfhub.in</span>
                <p className="text-[11px] text-muted-foreground/70">
                  Typical response time: under 2 hours
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-foreground block">Phone Support</span>
                <span className="text-muted-foreground">+91-80-45678900</span>
                <p className="text-[11px] text-muted-foreground/70">
                  Mon - Sun: 7:00 AM - 11:00 PM IST
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-foreground block">Headquarters</span>
                <span className="text-muted-foreground">
                  Turf Host Technologies Pvt. Ltd.
                  <br />
                  Indiranagar, Bangalore, Karnataka - 560038
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 rounded-3xl bg-card border border-border space-y-4">
          <h2 className="text-lg font-bold text-foreground">Turf Partnerships</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Are you a turf venue owner or tournament organizer looking to partner with Turf Host?
            Send us an inquiry and our regional account manager will visit your facility.
          </p>
          <div className="pt-2">
            <a
              href="mailto:partnerships@turfhub.in"
              className="inline-flex items-center justify-center w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 transition-colors"
            >
              Email partnerships@turfhub.in
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
