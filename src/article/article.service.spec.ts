import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ArticleService } from './article.service';
import { ArticleEntity } from './article.entity';
import { Comment } from './comment.entity';
import { UserEntity } from '../user/user.entity';
import { FollowsEntity } from '../profile/follows.entity';

describe('ArticleService', () => {
  let articleService: ArticleService;
  let articleRepository: { createQueryBuilder: jest.Mock };
  let userRepository: { findOne: jest.Mock };
  let qb: {
    leftJoinAndSelect: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    orderBy: jest.Mock;
    getCount: jest.Mock;
    limit: jest.Mock;
    offset: jest.Mock;
    getMany: jest.Mock;
  };

  beforeEach(async () => {
    qb = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(0),
      limit: jest.fn().mockReturnThis(),
      offset: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };

    articleRepository = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    };

    userRepository = {
      findOne: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        ArticleService,
        { provide: getRepositoryToken(ArticleEntity), useValue: articleRepository },
        { provide: getRepositoryToken(Comment), useValue: {} },
        { provide: getRepositoryToken(UserEntity), useValue: userRepository },
        { provide: getRepositoryToken(FollowsEntity), useValue: {} },
      ],
    }).compile();

    articleService = module.get<ArticleService>(ArticleService);
  });

  describe('findAll', () => {
    it('should filter articles by existing author', async () => {
      const author = { id: 42, username: 'alice' };
      const article = new ArticleEntity();
      article.id = 1;
      article.title = 'Test';

      userRepository.findOne.mockResolvedValue(author);
      qb.getCount.mockResolvedValue(1);
      qb.getMany.mockResolvedValue([article]);

      const result = await articleService.findAll({ author: 'alice' });

      expect(userRepository.findOne).toHaveBeenCalledWith({ username: 'alice' });
      expect(qb.andWhere).toHaveBeenCalledWith('article.authorId = :id', { id: 42 });
      expect(result).toEqual({ articles: [article], articlesCount: 1 });
    });

    it('should return empty result when author does not exist', async () => {
      userRepository.findOne.mockResolvedValue(undefined);

      const result = await articleService.findAll({ author: 'nonexistent' });

      expect(userRepository.findOne).toHaveBeenCalledWith({ username: 'nonexistent' });
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.getCount).not.toHaveBeenCalled();
      expect(qb.getMany).not.toHaveBeenCalled();
      expect(result).toEqual({ articles: [], articlesCount: 0 });
    });

    it('should return empty result when author query is empty', async () => {
      const result = await articleService.findAll({ author: '' });

      expect(userRepository.findOne).not.toHaveBeenCalled();
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(result).toEqual({ articles: [], articlesCount: 0 });
    });
  });
});
