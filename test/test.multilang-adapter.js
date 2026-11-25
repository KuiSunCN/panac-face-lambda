const adapter = require('../src/lib/multilang-adapter');
var sample_select = {
  select: {
    id: 'c.id',
    name: 'c.name',
    username: 'u.name'
  },
  from: {
    c: 'camera',
    u: 'user'
  },
  where: {
    and: [
      {equal: ['c.name', '1']},
      {equal: ['c.offset', 1]},
      {like: ['c.name', '\'玄関\'']},
    ]
  },
  orderby: [
    'c.name'
  ]
}
var sample_select_no_cond = {
  select: {
    id: 'c.id',
    name: 'c.name'
  },
  from: {
    c: 'camera'
  },
  orderby: [
    'c.name'
  ],
  groupby: [
    'c.name'
  ]
}
var sample_select_simple = {
  select: {
    id: 'c.id',
    name: 'c.name'
  },
  from: {
    c: 'camera'
  }
}
var sample_update = {
  update: {
    c: 'camera'
  },
  set: {
    name: '\'日本語名\'',
    offset: -1
  },
  where: {
    and: [
      {equal: ['c.name', '1']},
      {like: ['c.name', '\'玄関\'']}
    ]
  }
}
var sample_update_one_cond = {
  update: {
    c: 'camera'
  },
  set: {
    name: '\'eng name\'',
    offset: -1
  },
  where: {
    and: [
      {equal: ['c.id', '1']}
    ]
  }
}
var sample_insert = {
  insert: {
    c: 'camera'
  },
  values: {
    name: '\'english name\'',
    offset: -2
  }
}

describe('multilang-adapter', () => {
  describe('select', () => {
    it('check select sql', () => {
      expect(adapter.getSql(sample_select, 'en'))
      .to.equal(`select c.id as id,c.name_en as name,u.name as username from camera c,user u where c.name_en = 1 and c.offset = 1 and c.name_en like \'玄関\' order by c.name_en`);
    });
    it('check no condition', () => {
      expect(adapter.getSql(sample_select_no_cond, 'en'))
      .to.equal(`select c.id as id,c.name_en as name from camera c order by c.name_en group by c.name_en`);
    });
    it('simple select', () => {
      expect(adapter.getSql(sample_select_simple, 'en'))
      .to.equal(`select c.id as id,c.name_en as name from camera c`);
    });
  });

  describe('update', () => {
    it('check update sql', () => {
      expect(adapter.getSql(sample_update, 'en'))
      .to.equal(`update camera c set name_en = '日本語名',offset = -1 where c.name_en = 1 and c.name_en like \'玄関\'`);
    });
    it('check update one condition', () => {
      expect(adapter.getSql(sample_update_one_cond, 'en'))
      .to.equal(`update camera c set name_en = 'eng name',offset = -1 where c.id = 1`);
    });
  });

  describe('insert', () => {
    it('check insert sql', () => {
      expect(adapter.getSql(sample_insert, 'en'))
      .to.equal(`insert into camera (name_en,offset) values ('english name',-2)`);
    });
  });
});