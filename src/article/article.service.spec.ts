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
  });
});
