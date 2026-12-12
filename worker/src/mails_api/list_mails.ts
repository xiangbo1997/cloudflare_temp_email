import { Context } from 'hono';

import { handleMailListQuery, updateAddressUpdatedAt } from '../common';
import i18n from '../i18n';

export const listAddressMails = async (c: Context<HonoCustomType>): Promise<Response> => {
    const { address } = c.get('jwtPayload');
    if (!address) return c.json({ error: 'No address' }, 400);

    const { limit, offset, before_id } = c.req.query();
    if (before_id !== undefined) {
        const beforeId = Number(before_id);
        if (!/^\d+$/.test(before_id) || !Number.isSafeInteger(beforeId) || beforeId < 1
            || (offset !== undefined && offset !== '0')) {
            return c.text(i18n.getMessagesbyContext(c).InvalidBeforeIdMsg, 400);
        }
        return handleMailListQuery(c,
            `SELECT * FROM raw_mails where address = ? and id < ?`,
            null, [address, beforeId], limit, 0
        );
    }

    if (Number.parseInt(offset) === 0) updateAddressUpdatedAt(c, address);
    return handleMailListQuery(c,
        `SELECT * FROM raw_mails where address = ?`,
        `SELECT count(*) as count FROM raw_mails where address = ?`,
        [address], limit, offset
    );
};
