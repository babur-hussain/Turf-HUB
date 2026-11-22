export class VenueApprovedEvent {
  constructor(
    public readonly venueId: string,
    public readonly tenantId: string,
  ) {}
}

export class VenueRejectedEvent {
  constructor(
    public readonly venueId: string,
    public readonly tenantId: string,
    public readonly reason: string,
  ) {}
}

export class VenuePausedEvent {
  constructor(
    public readonly venueId: string,
    public readonly tenantId: string,
    public readonly reason?: string,
  ) {}
}
