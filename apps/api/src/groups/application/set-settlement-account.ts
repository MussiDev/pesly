import { ResourceNotFound } from '../../shared/access';
import { GroupSettlementAccountInvalid } from '../domain/errors';
import { settlementSeenBy, type SettlementView } from '../domain/settlement';
import { GroupAccess } from './group-access';
import type { GroupRepository } from './ports/group-repository';
import type { GroupSettlementRepository } from './ports/group-settlement-repository';
import type { SettlementAccountChecker } from './ports/settlement-account-checker';

export interface SetSettlementAccountDependencies {
  groups: GroupRepository;
  settlements: GroupSettlementRepository;
  accounts: SettlementAccountChecker;
}

export class SetSettlementAccount {
  private readonly access: GroupAccess;

  constructor(private readonly deps: SetSettlementAccountDependencies) {
    this.access = new GroupAccess(deps.groups);
  }

  /**
   * The receiver says in which of their accounts a payment entered, whoever recorded it and as many
   * times as they want. Nobody else can: for the rest of the group it answers like a payment that
   * does not exist.
   */
  async execute(
    userId: string,
    groupId: string,
    settlementId: string,
    accountId: string | null,
  ): Promise<SettlementView> {
    const caller = await this.access.member(userId, groupId);
    const settlement = await this.deps.settlements.getSettlement(groupId, settlementId);
    if (settlement === null || settlement.toMemberId !== caller.id) throw new ResourceNotFound();
    if (
      accountId !== null &&
      !(await this.deps.accounts.isUsable({ userId, accountId, currency: settlement.currency }))
    ) {
      throw new GroupSettlementAccountInvalid();
    }
    const stored = await this.deps.settlements.setReceiverAccount({
      groupId,
      settlementId,
      memberId: caller.id,
      accountId,
    });
    return settlementSeenBy(stored, caller.id);
  }
}
