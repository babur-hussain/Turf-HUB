export class MatchCreatedDomainEvent {
  constructor(
    public readonly matchId: string,
    public readonly tenantId: string,
    public readonly venueId: string,
    public readonly sport: string,
    public readonly title?: string,
  ) {}
}

export class MatchStartedDomainEvent {
  constructor(
    public readonly matchId: string,
    public readonly tenantId: string,
    public readonly sport: string,
  ) {}
}

export class MatchMilestoneDomainEvent {
  constructor(
    public readonly matchId: string,
    public readonly tenantId: string,
    public readonly sport: string,
    public readonly seq: number,
    public readonly kind: string,
    public readonly data: Record<string, unknown>,
  ) {}
}

export class MatchCompletedDomainEvent {
  constructor(
    public readonly matchId: string,
    public readonly tenantId: string,
    public readonly sport: string,
    public readonly result: Record<string, unknown> | undefined,
    public readonly venueName: string,
    public readonly participantUserIds: string[],
  ) {}
}

export class MatchResultRevisedDomainEvent {
  constructor(
    public readonly matchId: string,
    public readonly tenantId: string,
    public readonly revision: number,
    public readonly result: Record<string, unknown> | undefined,
    public readonly reason: string,
    public readonly participantUserIds: string[],
  ) {}
}

export class ParticipantAddedDomainEvent {
  constructor(
    public readonly matchId: string,
    public readonly tenantId: string,
    public readonly participantId: string,
    public readonly displayName: string,
    public readonly claimCodeProvided: boolean,
  ) {}
}

export class ParticipantClaimedDomainEvent {
  constructor(
    public readonly matchId: string,
    public readonly tenantId: string,
    public readonly participantId: string,
    public readonly userId: string,
  ) {}
}
