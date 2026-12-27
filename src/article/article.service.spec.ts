import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as typeorm from 'typeorm';
import { ArticleEntity } from './article.entity';
import { ArticleService } from './article.service';
import { Comment } from './comment.entity';
import { FollowsEntity } from '../profile/follows.entity';
import { UserEntity } from '../user/user.entity';

jest.mock('typeorm', () => ({
  ...jest.requireActual('typeorm'),
  getRepository: jest.fn(),
}));

describe('ArticleService', () => {
  let articleService: ArticleService;
  let userRepository: { findOne: jest.Mock };
  let qb: {
    leftJoinAndSelect: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    orderBy: jest.Mock;
    limit: jest.Mock;
    offset: jest.Mock;
    getCount: jest.Mock;
    getMany: jest.Mock;
  };

  beforeEach(async () => {
    qb = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      offset: jest.fn().mockReturnThis(),
      getCount: jest.fn(),
      getMany: jest.fn(),
    };

    (typeorm.getRepository as jest.Mock).mockReturnValue({
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    });

    userRepository = {
      findOne: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        ArticleService,
        { provide: getRepositoryToken(ArticleEntity), useValue: {} },
        { provide: getRepositoryToken(Comment), useValue: {} },
        { provide: getRepositoryToken(UserEntity), useValue: userRepository },
        { provide: getRepositoryToken(FollowsEntity), useValue: {} },
      ],
    }).compile();

    articleService = module.get<ArticleService>(ArticleService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('returns an empty list and articlesCount 0 when author is unknown', async () => {
      userRepository.findOne.mockResolvedValue(undefined);

      const result = await articleService.findAll({ author: 'unknown-user' });

      expect(result).toEqual({ articles: [], articlesCount: 0 });
      expect(userRepository.findOne).toHaveBeenCalledWith({ username: 'unknown-user' });
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.getCount).not.toHaveBeenCalled();
      expect(qb.getMany).not.toHaveBeenCalled();
    });

    it('returns the author articles when author is known', async () => {
      const article = new ArticleEntity();
      article.id = 1;
      article.slug = 'hello-world';
      article.title = 'Hello World';

      userRepository.findOne.mockResolvedValue({ id: 42, username: 'known-user' });
      qb.getCount.mockResolvedValue(1);
      qb.getMany.mockResolvedValue([article]);

      const result = await articleService.findAll({ author: 'known-user' });

      expect(result).toEqual({ articles: [article], articlesCount: 1 });
      expect(userRepository.findOne).toHaveBeenCalledWith({ username: 'known-user' });
      expect(qb.andWhere).toHaveBeenCalledWith('article.authorId = :id', { id: 42 });
    });

    it('returns favorited articles and filters by article.id IN (:ids) with favorites relation loaded', async () => {
      const articleA = new ArticleEntity();
      articleA.id = 101;
      articleA.slug = 'article-a';
      articleA.title = 'Article A';

      const articleB = new ArticleEntity();
      articleB.id = 102;
      articleB.slug = 'article-b';
      articleB.title = 'Article B';

      userRepository.findOne.mockResolvedValue({
        id: 1,
        username: 'u',
        favorites: [articleA, articleB],
      });
      qb.getCount.mockResolvedValue(2);
      qb.getMany.mockResolvedValue([articleA, articleB]);

      const result = await articleService.findAll({ favorited: 'u' });

      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { username: 'u' },
        relations: ['favorites'],
      });
      expect(qb.andWhere).toHaveBeenCalledWith('article.id IN (:ids)', { ids: [101, 102] });
      expect(result).toEqual({ articles: [articleA, articleB], articlesCount: 2 });
    });

    it('excludes articles authored by the user that are not favorited', async () => {
      const favoritedArticle = Object.assign(new ArticleEntity(), {
        id: 10,
        slug: 'favorited-by-u',
        title: 'Favorited by u',
        author: Object.assign(new UserEntity(), { id: 99, username: 'other' }),
      });
      const authoredNotFavorited = Object.assign(new ArticleEntity(), {
        id: 20,
        slug: 'authored-by-u',
        title: 'Authored by u',
        author: Object.assign(new UserEntity(), { id: 10, username: 'u' }),
      });
      const allArticles = [favoritedArticle, authoredNotFavorited];

      let filtered = [...allArticles];
      qb.andWhere.mockImplementation((clause: string, params: { ids?: number[] }) => {
        if (clause === 'article.id IN (:ids)' && params && params.ids) {
          filtered = filtered.filter(a => params.ids.includes(a.id));
        } else if (clause === 'article.authorId IN (:ids)' && params && params.ids) {
          filtered = filtered.filter(a => a.author && params.ids.includes(a.author.id));
        }
        return qb;
      });
      qb.getCount.mockImplementation(async () => filtered.length);
      qb.getMany.mockImplementation(async () => filtered);

      userRepository.findOne.mockResolvedValue({
        id: 10,
        username: 'u',
        favorites: [favoritedArticle],
      });

      const result = await articleService.findAll({ favorited: 'u' });

      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { username: 'u' },
        relations: ['favorites'],
      });
      expect(qb.andWhere).toHaveBeenCalledWith('article.id IN (:ids)', { ids: [10] });
      expect(qb.andWhere).not.toHaveBeenCalledWith('article.authorId IN (:ids)', expect.anything());
      expect(result).toEqual({ articles: [favoritedArticle], articlesCount: 1 });
      expect(result.articles).not.toContain(authoredNotFavorited);
    });

    it('returns an empty list and articlesCount 0 without throwing when favorited user is unknown', async () => {
      userRepository.findOne.mockResolvedValue(undefined);

      const result = await articleService.findAll({ favorited: 'unknown-user' });

      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { username: 'unknown-user' },
        relations: ['favorites'],
      });
      expect(result).toEqual({ articles: [], articlesCount: 0 });
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.getCount).not.toHaveBeenCalled();
      expect(qb.getMany).not.toHaveBeenCalled();
    });

    it('returns an empty list and articlesCount 0 when favorited user has no favorites', async () => {
      userRepository.findOne.mockResolvedValue({
        id: 2,
        username: 'no-favs',
        favorites: [],
      });

      const result = await articleService.findAll({ favorited: 'no-favs' });

      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { username: 'no-favs' },
        relations: ['favorites'],
      });
      expect(result).toEqual({ articles: [], articlesCount: 0 });
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.getCount).not.toHaveBeenCalled();
      expect(qb.getMany).not.toHaveBeenCalled();
    });

    it('applies all filters and pagination when favorited is combined with tag, author, limit, and offset', async () => {
      const articleA = Object.assign(new ArticleEntity(), {
        id: 101,
        slug: 'article-a',
        title: 'Article A',
      });
      const articleB = Object.assign(new ArticleEntity(), {
        id: 102,
        slug: 'article-b',
        title: 'Article B',
      });

      userRepository.findOne
        .mockResolvedValueOnce({ id: 7, username: 'alice' })
        .mockResolvedValueOnce({ id: 8, username: 'bob', favorites: [articleA, articleB] });
      qb.getCount.mockResolvedValue(2);
      qb.getMany.mockResolvedValue([articleB]);

      const result = await articleService.findAll({
        tag: 'nestjs',
        author: 'alice',
        favorited: 'bob',
        limit: 1,
        offset: 1,
      });

      expect(userRepository.findOne).toHaveBeenNthCalledWith(1, { username: 'alice' });
      expect(userRepository.findOne).toHaveBeenNthCalledWith(2, {
        where: { username: 'bob' },
        relations: ['favorites'],
      });
      expect(qb.andWhere).toHaveBeenCalledWith('article.tagList LIKE :tag', { tag: '%nestjs%' });
      expect(qb.andWhere).toHaveBeenCalledWith('article.authorId = :id', { id: 7 });
      expect(qb.andWhere).toHaveBeenCalledWith('article.id IN (:ids)', { ids: [101, 102] });
      expect(qb.orderBy).toHaveBeenCalledWith('article.created', 'DESC');
      expect(qb.limit).toHaveBeenCalledWith(1);
      expect(qb.offset).toHaveBeenCalledWith(1);
      expect(result).toEqual({ articles: [articleB], articlesCount: 2 });
    });
  });
});
