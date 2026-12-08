<?php

use App\Http\Controllers\InquiryController;
use App\Http\Controllers\OwnerInquiryController;
use App\Http\Controllers\OwnerSessionController;
use App\Http\Middleware\EnsureOwner;
use Illuminate\Support\Facades\Route;

Route::get('/', [InquiryController::class, 'create'])->name('inquiries.create');
Route::post('/inquiries/start', [InquiryController::class, 'start'])->middleware('throttle:10,1')->name('inquiries.start');
Route::get('/inquiries/details', [InquiryController::class, 'details'])->name('inquiries.details');
Route::post('/inquiries/details', [InquiryController::class, 'clarify'])->middleware('throttle:10,1')->name('inquiries.clarify');
Route::get('/inquiries/review', [InquiryController::class, 'review'])->name('inquiries.review');
Route::post('/inquiries', [InquiryController::class, 'store'])->middleware('throttle:5,1')->name('inquiries.store');
Route::get('/inquiries/thank-you', [InquiryController::class, 'thankYou'])->name('inquiries.thank-you');

Route::get('/owner/login', [OwnerSessionController::class, 'create'])->middleware('guest')->name('owner.login');
Route::post('/owner/login', [OwnerSessionController::class, 'store'])->middleware(['guest', 'throttle:5,1'])->name('owner.login.store');
Route::post('/owner/logout', [OwnerSessionController::class, 'destroy'])->middleware('auth')->name('owner.logout');

Route::middleware(['auth', EnsureOwner::class])->prefix('owner')->name('owner.')->group(function () {
    Route::get('/inquiries', [OwnerInquiryController::class, 'index'])->name('inquiries.index');
    Route::get('/inquiries/{inquiry}', [OwnerInquiryController::class, 'show'])->name('inquiries.show');
    Route::delete('/inquiries/{inquiry}', [OwnerInquiryController::class, 'destroy'])->name('inquiries.destroy');
});
