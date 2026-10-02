
with b as (
  insert into public.books (barcode, title, author, published_year, subject, class_level, category, price, location, threshold) values
  ('BK0001','Mathematics Textbook','NCERT',2023,'Mathematics','Class 4','Academic',180,'S04-R02',5),
  ('BK0002','The Jungle Book','Rudyard Kipling',1894,'English','General','Fiction',250,'G01-R01',2),
  ('BK0003','Wings of Fire','A. P. J. Abdul Kalam',1999,'Biography','General','Non-fiction',320,'G02-R03',2),
  ('BK0004','Science for Class 8','NCERT',2022,'Science','Class 8','Academic',210,'S08-R03',5),
  ('BK0005','Malgudi Days','R. K. Narayan',1943,'English','General','Stories',280,'G01-R02',2),
  ('BK0006','Tinkle Digest Vol. 12','Various',2021,'Comics','General','Comics',150,'G05-R01',1),
  ('BK0007','Indian History Atlas','Oxford',2020,'Social Studies','Class 10','Academic',650,'S10-R04',1),
  ('BK0008','Cricket: The Complete Guide','Sunil Gavaskar',2015,'Sports','General','Sports',400,'G06-R01',2)
  returning id, barcode
), n as (select barcode, case barcode when 'BK0001' then 100 when 'BK0002' then 4 when 'BK0003' then 3 when 'BK0004' then 20
  when 'BK0005' then 3 when 'BK0006' then 1 when 'BK0007' then 1 else 2 end as cnt from b)
insert into public.book_copies (book_id, accession)
select b.id, b.barcode || '-' || lpad(g::text, 3, '0') from b join n using (barcode), generate_series(1, n.cnt) g;
