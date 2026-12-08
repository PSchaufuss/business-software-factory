<?php

namespace App\Http\Requests;

use App\Support\InquiryQuestions;
use Illuminate\Foundation\Http\FormRequest;

class ClarifyInquiryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $keys = array_keys(InquiryQuestions::forAnswers($this->session()->get('inquiry.step1', [])));
        $rules = ['clarifications' => ['required', 'array:'.implode(',', $keys)]];

        foreach ($keys as $key) {
            $rules['clarifications.'.$key] = ['nullable', 'string', 'max:1000'];
        }

        return $rules;
    }
}
