# Book Borrowing Beacon

A web-based library management system for schools/colleges with strict borrowing rules, where students can hold a maximum of 2 books at a time.

Students: search, borrow (via librarian), view their issued books, due dates, fines, history

Librarian: issue, return, manage catalogue, users, fines, reports.

 Students: max 2 active books at a time

 Teachers/Staff: max 5 books (default, configurable)

 Clean, utilitarian, high information density for librarian views

Student view is simple: "My Books" card + search

 Hard blocks shown as clear red banners with reason ("Cannot issue: student has 2 active books")

 Confirmation dialogs for destructive/override actions  for destructive/override actions
If a book is having 100 copies, for up to 30% of the copies you can hold( there is an option called place hold option for students and the staff. so that they can register for the book in before hand and collect it later, with in a certain time period.)
this place hold option is for first come first serve

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://book-borrowing-beacon.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/561883a9-9592-4c01-ba7e-0562a655ad60).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
