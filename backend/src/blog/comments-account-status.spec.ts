import { jest } from '@jest/globals';
import { CommentsService } from './comments.service';

function setup(author: any) {
  const row = { _id: 'comment', content: 'Preserved comment', author };
  const query: any = {};
  for (const key of ['sort', 'skip', 'limit']) query[key] = () => query;
  query.populate = async () => [
    {
      toObject: () => ({
        ...row,
        author: row.author ? { ...row.author } : null,
      }),
    },
  ];
  const comments: any = { find: () => query, countDocuments: async () => 1 };
  const posts: any = { findOne: async () => ({ _id: 'post' }) };
  return new CommentsService(comments, posts);
}

describe('ACC-12 deleted commenter identity', () => {
  for (const author of [
    null,
    {
      _id: 'old-user',
      firstName: 'Private',
      lastName: 'Name',
      status: 'deleted',
    },
  ]) {
    it('preserves the comment and replaces the deactivated identity', async () => {
      const result = await setup(author).listForPost('post', {
        page: 1,
        limit: 10,
      } as any);
      expect(result.data[0].content).toBe('Preserved comment');
      expect(result.data[0].author.name).toBe('Deleted user');
      expect(JSON.stringify(result)).not.toMatch(/Private|old-user|deleted/);
    });
  }
  for (const status of ['active', 'suspended'])
    it(`preserves the public name for ${status} accounts`, async () => {
      const result = await setup({
        firstName: 'Visible',
        lastName: 'Name',
        status,
      }).listForPost('post', { page: 1, limit: 10 } as any);
      expect(result.data[0].author.firstName).toBe('Visible');
      expect(result.data[0].author.status).toBeUndefined();
    });
});
