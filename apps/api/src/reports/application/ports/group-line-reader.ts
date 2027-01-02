import type { AccessScope } from '../../../shared/access';
import type { GroupLine } from '../../domain/group-lines';

/** What the groups of the caller add to the reports besides their shares, oldest first. */
export interface GroupLineReader {
  groupLines(scope: AccessScope): Promise<GroupLine[]>;
}
